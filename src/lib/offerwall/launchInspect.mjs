/**
 * First-party Earn Diamonds launch inspector.
 *
 * Used by:
 *   1. GET /api/offerwall/launch — walks up to 5 HTTP 301/302/303/307/308 hops
 *      (3.5s total budget, forwarding User-Agent and X-Forwarded-For for MMP
 *      attribution) to detect App Store / Google Play redirects vs web targets
 *      and X-Frame-Options / CSP frame-ancestors blocks.
 *      A task opens in a frame only when every address on its way there is one
 *      our own frame-src lists; any other opens in its own tab (opensInTab).
 *   2. src/lib/offerwall/engine/sync.mjs — asks again whether a task hidden for
 *      its dead link answers. A page that refuses a frame is never hidden: it
 *      opens in a tab.
 */

import frameHosts from '../security/frameHosts.js';
import { getMicroTaskProvider } from './engine/registry.mjs';

const STORE_HTTPS_HOSTS = new Set(['apps.apple.com', 'itunes.apple.com', 'play.google.com']);
const APPLE_STORE_HOSTS = new Set(['apps.apple.com', 'itunes.apple.com']);

export const ALLOWED_PARTNER_CLICK_HOSTS = Object.freeze([
  'offerwall.gg',
  'admantum.com',
  'www.admantum.com',
  'offery.io',
  'www.offery.io',
  'ogads.com',
  'offerclk.net',
  'appcomplete.org',
  'trkoffer.org',
  'unlockcontent.net',
  'installchecker.com',
  'appinstallcheck.com',
  'verifyuser.org',
  'gemiwall.com',
  'api.gemiwall.com',
  'mylead.global',
  'track.mylead.global',
  'mylead.eu',
  'bitlabs.ai',
  'web.bitlabs.ai',
  'api.bitlabs.ai',
  'cpx-research.com',
  'offers.cpx-research.com',
  'live-api.cpx-research.com',
  'inbrain.ai',
  'www.inbrain.ai',
  'surveys.inbrain.ai',
  'rapidoreach.com',
  'www.rapidoreach.com',
  'rewardtym.online',
  'ayet.io',
  'offerwall.ayet.io',
  'adgem.com',
  'api.adgem.com',
  'lootably.com',
  'wall.lootably.com',
  'torox.io',
  'wall.torox.io',
  'adgaterewards.com',
  'wall.adgaterewards.com',
  'revenueuniverse.com',
  'wall.revenueuniverse.com',
  'monlix.com',
  'rewards.monlix.com',
  'timewall.io',
  'www.timewall.io',
  'primeearn.com',
  'partners.primeearn.com',
  'monetize.primeearn.com',
  'tapresearch.com',
  'www.tapresearch.com',
  'theoremreach.com',
  'api.wall.torox.io',
  'prmin.net',
  'wall.bradium.com',
  'bradium.com',
  'perkox.com',
  'wall.perkox.com',
  'tracking.perkox.com',
  'api.perkox.com',
]);

export function allowedStoreUrl(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > 2048) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  const protocol = url.protocol.toLowerCase();
  if (protocol === 'https:') {
    if (!STORE_HTTPS_HOSTS.has(url.hostname.toLowerCase())) return null;
    return url.toString();
  }
  if (protocol === 'market:') return url.toString();
  if (protocol === 'itms-apps:') {
    const host = url.hostname.toLowerCase();
    if (host && !APPLE_STORE_HOSTS.has(host)) return null;
    return url.toString();
  }
  return null;
}

/**
 * The https page of the same app listing, its query kept (a partner's referrer
 * rides there). Android trackers answer market://, which no iPhone, no computer
 * and not every in-app browser can open, and which Club Arena refuses.
 */
export function storeListingUrl(raw) {
  const safe = allowedStoreUrl(raw);
  if (!safe) return null;
  const url = new URL(safe);
  if (url.protocol === 'market:' && url.hostname === 'details' && url.searchParams.get('id')) {
    return `https://play.google.com/store/apps/details${url.search}`;
  }
  if (url.protocol === 'itms-apps:' && url.hostname) return `https://${url.hostname}${url.pathname}${url.search}`;
  return safe;
}

export function isPrivateOrInternalHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost'
    || host.endsWith('.localhost')
    || host.endsWith('.local')
    || host.endsWith('.internal')
    || host === '0.0.0.0'
    || host === '::1'
    || host === '::'
  ) {
    return true;
  }
  if (/^(10\.|127\.|192\.168\.|169\.254\.|0\.)/.test(host)) return true;
  const m172 = host.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const m100 = host.match(/^100\.(\d+)\./);
  if (m100) {
    const second = Number(m100[1]);
    if (second >= 64 && second <= 127) return true;
  }
  if (/^(fc|fd|fe80):|^::ffff:/i.test(host)) return true;
  return false;
}

export function isAllowedPartnerClickHost(hostname, extraHosts = []) {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host || isPrivateOrInternalHost(host)) return false;
  const allowed = [...ALLOWED_PARTNER_CLICK_HOSTS, ...(Array.isArray(extraHosts) ? extraHosts : [])];
  for (const candidate of allowed) {
    const clean = String(candidate || '').trim().toLowerCase();
    if (!clean) continue;
    if (host === clean || host.endsWith(`.${clean}`)) return true;
  }
  return false;
}

export function isSafePublicHttpUrl(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 2048) return false;
  try {
    const url = new URL(text);
    if (url.username || url.password) return false;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    return !isPrivateOrInternalHost(url.hostname);
  } catch {
    return false;
  }
}

function readHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return String(headers.get(name) || '').trim();
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? String(v.join(', ')).trim() : String(v || '').trim();
    }
  }
  return '';
}

/**
 * Inspect response headers to determine whether framing inside
 * https://smarter.poker is explicitly blocked by X-Frame-Options or CSP.
 */
export function isFrameBlockedByHeaders(headers) {
  const xfo = readHeader(headers, 'x-frame-options').toLowerCase();
  if (/\b(deny|sameorigin)\b/.test(xfo)) {
    return true;
  }
  const csp = readHeader(headers, 'content-security-policy');
  if (!csp) return false;
  const directives = csp.split(';').map((part) => part.trim()).filter(Boolean);
  for (const directive of directives) {
    if (!/^frame-ancestors\b/i.test(directive)) continue;
    const tokens = directive
      .replace(/^frame-ancestors\b/i, '')
      .trim()
      .split(/\s+/)
      .map((t) => t.toLowerCase())
      .filter(Boolean);
    if (!tokens.length) continue;
    if (tokens.includes("'none'")) return true;
    const allowsSmarterPoker = tokens.some((token) => (
      token === '*'
      || token === 'https:'
      || token === 'https://*'
      || token === 'https://smarter.poker'
      || token === 'smarter.poker'
      || token === '*.smarter.poker'
      || token === 'https://*.smarter.poker'
    ));
    if (!allowsSmarterPoker) return true;
  }
  return false;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Walk up to maxHops HTTP redirects within budgetMs to classify an offer click
 * URL as either a native App Store / Play Store install handoff or an internal
 * iframe web target (with pre-checked frameability).
 */
export async function inspectOfferLaunch({
  clickUrl,
  clientIpAddr = '',
  clientUserAgent = '',
  fetchImpl = fetch,
  budgetMs = 3500,
  maxHops = 5,
  method = 'GET',
} = {}) {
  const original = String(clickUrl || '').trim();
  const directStore = storeListingUrl(original);
  if (directStore) {
    return { mode: 'store', storeUrl: directStore, frameBlocked: false, hops: 0 };
  }
  if (!isSafePublicHttpUrl(original)) {
    return { mode: 'invalid', error: 'Unsafe Or Invalid Launch URL', hops: 0 };
  }

  const deadline = Date.now() + Math.max(250, Number(budgetMs) || 3500);
  let currentUrl = original;
  let hops = 0;
  const chain = [original];

  while (hops < maxHops) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 50) {
      return { mode: 'frame', frameUrl: original, finalUrl: currentUrl, frameBlocked: false, hops, chain, timedOut: true };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remainingMs);
    let response;
    try {
      const headers = {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      };
      if (clientUserAgent) headers['User-Agent'] = String(clientUserAgent).slice(0, 400);
      if (clientIpAddr && !isPrivateOrInternalHost(clientIpAddr)) {
        headers['X-Forwarded-For'] = String(clientIpAddr).trim();
      }
      response = await fetchImpl(currentUrl, {
        method,
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timer);
      return { mode: 'frame', frameUrl: original, finalUrl: currentUrl, frameBlocked: false, hops, chain, timedOut: true };
    } finally {
      clearTimeout(timer);
    }

    try {
      if (response?.body && typeof response.body.cancel === 'function') {
        void response.body.cancel().catch(() => {});
      }
    } catch {
      // Ignore stream cancel errors on mocks.
    }

    const status = Number(response?.status || 0);
    const location = readHeader(response?.headers, 'location');

    if (REDIRECT_STATUSES.has(status) && location) {
      hops += 1;
      let resolved = '';
      try {
        resolved = new URL(location, currentUrl).toString();
      } catch {
        resolved = location.trim();
      }
      const storeMatch = storeListingUrl(resolved);
      if (storeMatch) {
        return { mode: 'store', storeUrl: storeMatch, frameBlocked: false, hops };
      }
      if (!isSafePublicHttpUrl(resolved)) {
        return { mode: 'frame', frameUrl: original, finalUrl: currentUrl, frameBlocked: true, hops, chain };
      }
      currentUrl = resolved;
      chain.push(resolved);
      continue;
    }

    if (method === 'HEAD' && (status === 405 || status === 501)) {
      return inspectOfferLaunch({
        clickUrl: currentUrl,
        clientIpAddr,
        clientUserAgent,
        fetchImpl,
        budgetMs: Math.max(300, deadline - Date.now()),
        maxHops: Math.max(1, maxHops - hops),
        method: 'GET',
      }).then((res) => ({
        ...res,
        ...(res.mode === 'frame' ? { frameUrl: original, chain: [...chain, ...(res.chain || []).slice(1)] } : {}),
        hops: hops + (res.hops || 0),
      }));
    }

    const frameBlocked = isFrameBlockedByHeaders(response?.headers);
    return {
      mode: 'frame',
      frameUrl: original,
      finalUrl: currentUrl,
      frameBlocked,
      hops,
      chain,
      partnerStatus: status,
    };
  }

  return {
    mode: 'frame',
    frameUrl: original,
    finalUrl: currentUrl,
    frameBlocked: false,
    hops,
    chain,
    // Still being sent on: nobody knows where it ends.
    timedOut: true,
  };
}

/**
 * Survey links are made for one player and move on to survey companies nobody
 * can name ahead. They always open in a tab, and we never visit one first: the
 * visit would come from our server and could use the player's entry up.
 */
export function isSurveyLink({ provider, offerId } = {}) {
  return getMicroTaskProvider(String(provider || '').trim().toLowerCase())?.perPlayer === true
    || /(?:^|:)survey-/.test(String(offerId || ''));
}

/** True unless the whole way to the task is known and our frame-src allows every step of it. */
export function opensInTab(inspected) {
  return inspected?.frameBlocked === true || inspected?.timedOut === true
    || !Array.isArray(inspected?.chain) || !inspected.chain.every((url) => frameHosts.frameUrlAllowed(url));
}

/**
 * A frame is known to stay empty: the page refuses frames, or a step it takes is
 * not on our frame list. Not knowing the end is not that. A page loaded before
 * `openIn` existed reads only this, and would refuse a task that works.
 */
export function frameStaysEmpty(inspected) {
  return inspected?.frameBlocked === true
    || (Array.isArray(inspected?.chain) && inspected.chain.some((url) => !frameHosts.frameUrlAllowed(url)));
}

/**
 * What one look at a link proves. 'dead': the page is gone (404 or 410).
 * 'failing': the partner's own server answered 5xx. 'answers': anything else we
 * could read; an advertiser that refuses our server with a 5xx may still open
 * for the player. 'unknown': no answer.
 */
export function launchVerdict(inspected) {
  if (inspected?.mode === 'store') return 'answers';
  const status = Number(inspected?.partnerStatus || 0);
  if (inspected?.mode !== 'frame' || inspected.timedOut || !status) return 'unknown';
  if (status === 404 || status === 410) return 'dead';
  if (status < 500) return 'answers';
  const [first, last] = [inspected.frameUrl, inspected.finalUrl].map((raw) => {
    try { return new URL(raw).hostname.toLowerCase(); } catch { return ''; }
  });
  return last === first || isAllowedPartnerClickHost(last) ? 'failing' : 'answers';
}
