/**
 * First-party Meta attribution & OAuth continuity cookies (Domain=.smarter.poker).
 *
 * Pure, zero-dependency module safe in Next.js Edge middleware, Node API routes,
 * and browser bundles (never imports node:*).
 *
 * Why this exists:
 * Inside iOS Facebook/Messenger WKWebView, bouncing across smarter.poker ->
 * auth.smarter.poker -> m.facebook.com -> smarter.poker/auth/callback often
 * wipes client-side sessionStorage or strips third-party/JS-set cookies.
 * Persisting fbclid, lead_id, and UTM params in a first-party SameSite=Lax
 * cookie on .smarter.poker keeps Meta CAPI attribution and PostHog properties
 * intact end-to-end across every OAuth redirect.
 */

export const META_ATTR_COOKIE_NAME = 'sp_meta_attr';
export const META_NEXT_COOKIE_NAME = 'sp_oauth_next';
export const META_ATTR_MAX_AGE_SECONDS = 90 * 24 * 60 * 60; // 90 days (matches Meta _fbc window)
export const META_NEXT_MAX_AGE_SECONDS = 15 * 60; // 15 minutes (OAuth round-trip window)

const FBCLID_RE = /^[A-Za-z0-9._-]{8,220}$/;
const LEAD_ID_RE = /^[0-9]{6,32}$/;
const UTM_RE = /^[A-Za-z0-9._:+/@ -]{1,120}$/;

function clean(value, maxLen, re) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  if (re && !re.test(trimmed)) return '';
  return trimmed;
}

export function cookieDomainForHost(hostname) {
  if (typeof hostname !== 'string') return undefined;
  const host = hostname.trim().toLowerCase().replace(/:\d+$/, '');
  if (host === 'smarter.poker' || host.endsWith('.smarter.poker')) {
    return '.smarter.poker';
  }
  return undefined;
}

export function readCookieFromHeader(cookieHeader, name) {
  if (typeof cookieHeader !== 'string' || !cookieHeader || !name) return '';
  const prefix = `${name}=`;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return '';
      }
    }
  }
  return '';
}

export function readBrowserCookie(name) {
  if (typeof document === 'undefined' || !document.cookie) return '';
  return readCookieFromHeader(document.cookie, name);
}

export function extractMetaAttrFromSearch(search, nowMs = Date.now()) {
  if (typeof search !== 'string' || !search) return null;
  const query = search.startsWith('?') ? search.slice(1) : search;
  if (!query) return null;
  let params;
  try {
    params = new URLSearchParams(query);
  } catch {
    return null;
  }
  const fbclid = clean(params.get('fbclid'), 220, FBCLID_RE);
  const leadId = clean(params.get('lead_id') || params.get('leadgen_id'), 32, LEAD_ID_RE);
  const utmSource = clean(params.get('utm_source'), 120, UTM_RE);
  const utmMedium = clean(params.get('utm_medium'), 120, UTM_RE);
  const utmCampaign = clean(params.get('utm_campaign'), 120, UTM_RE);
  const utmContent = clean(params.get('utm_content'), 120, UTM_RE);
  const utmTerm = clean(params.get('utm_term'), 120, UTM_RE);

  if (!fbclid && !leadId && !utmSource && !utmMedium && !utmCampaign && !utmContent && !utmTerm) {
    return null;
  }

  const out = { ts: Math.floor(Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now()) };
  if (fbclid) out.fbclid = fbclid;
  if (leadId) out.leadId = leadId;
  if (utmSource) out.utmSource = utmSource;
  if (utmMedium) out.utmMedium = utmMedium;
  if (utmCampaign) out.utmCampaign = utmCampaign;
  if (utmContent) out.utmContent = utmContent;
  if (utmTerm) out.utmTerm = utmTerm;
  return out;
}

export function parseMetaAttrCookie(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > 1500) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const out = {};
  const fbclid = clean(parsed.fbclid, 220, FBCLID_RE);
  const leadId = clean(parsed.leadId, 32, LEAD_ID_RE);
  const utmSource = clean(parsed.utmSource, 120, UTM_RE);
  const utmMedium = clean(parsed.utmMedium, 120, UTM_RE);
  const utmCampaign = clean(parsed.utmCampaign, 120, UTM_RE);
  const utmContent = clean(parsed.utmContent, 120, UTM_RE);
  const utmTerm = clean(parsed.utmTerm, 120, UTM_RE);
  if (fbclid) out.fbclid = fbclid;
  if (leadId) out.leadId = leadId;
  if (utmSource) out.utmSource = utmSource;
  if (utmMedium) out.utmMedium = utmMedium;
  if (utmCampaign) out.utmCampaign = utmCampaign;
  if (utmContent) out.utmContent = utmContent;
  if (utmTerm) out.utmTerm = utmTerm;
  if (Number.isFinite(Number(parsed.ts)) && Number(parsed.ts) > 0) {
    out.ts = Math.floor(Number(parsed.ts));
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Merge an incoming attribution payload onto an existing cookie value:
 * preserves first-touch UTMs when absent on the newer hit, while always
 * updating fbclid / leadId / ts when a fresh Meta click arrives.
 */
export function mergeMetaAttr(existing, incoming) {
  if (!incoming) return existing || null;
  if (!existing) return incoming;
  return {
    ...(existing.utmSource ? { utmSource: existing.utmSource } : {}),
    ...(existing.utmMedium ? { utmMedium: existing.utmMedium } : {}),
    ...(existing.utmCampaign ? { utmCampaign: existing.utmCampaign } : {}),
    ...(existing.utmContent ? { utmContent: existing.utmContent } : {}),
    ...(existing.utmTerm ? { utmTerm: existing.utmTerm } : {}),
    ...(existing.fbclid ? { fbclid: existing.fbclid } : {}),
    ...(existing.leadId ? { leadId: existing.leadId } : {}),
    ...(existing.ts ? { ts: existing.ts } : {}),
    ...incoming,
  };
}

export function serializeMetaAttrCookie(attr) {
  if (!attr || typeof attr !== 'object') return '';
  const serialized = JSON.stringify(attr);
  if (serialized.length > 1200) return '';
  return serialized;
}

/**
 * Validate a relative same-origin path for OAuth deep-link continuity.
 */
export function sanitizeOAuthNextPath(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return '';
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return '';
  if (/[\r\n\0]/.test(trimmed)) return '';
  return trimmed;
}

export function persistOAuthNextCookie(nextPath) {
  if (typeof document === 'undefined') return;
  const safe = sanitizeOAuthNextPath(nextPath);
  if (!safe) return;
  const domain = cookieDomainForHost(window.location?.hostname || '');
  const secure = window.location?.protocol === 'https:' ? '; Secure' : '';
  const domainPart = domain ? `; Domain=${domain}` : '';
  document.cookie = `${META_NEXT_COOKIE_NAME}=${encodeURIComponent(safe)}; Path=/; Max-Age=${META_NEXT_MAX_AGE_SECONDS}; SameSite=Lax${secure}${domainPart}`;
}

export function readAndClearOAuthNextCookie() {
  if (typeof document === 'undefined') return '';
  const raw = readBrowserCookie(META_NEXT_COOKIE_NAME);
  const safe = sanitizeOAuthNextPath(raw);
  if (raw) {
    const domain = cookieDomainForHost(window.location?.hostname || '');
    const domainPart = domain ? `; Domain=${domain}` : '';
    document.cookie = `${META_NEXT_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${domainPart}`;
    if (domainPart) {
      document.cookie = `${META_NEXT_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
    }
  }
  return safe;
}
