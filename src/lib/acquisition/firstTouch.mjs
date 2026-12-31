/**
 * First-touch acquisition attribution.
 *
 * LinkedIn and Reddit links carry utm_source / utm_medium / utm_campaign, but
 * until 2026-11-11 nothing on the site recorded them: Vercel Web Analytics is
 * not enabled for hub-vanguard, and PostHog only loads on the sign-up and
 * login pages, by which time the landing URL is gone. So a campaign tag was
 * thrown away on the first click.
 *
 * This keeps the FIRST tagged landing in localStorage (later visits never
 * overwrite it) and hands it to supabase.auth.signUp as user metadata, which
 * persists on auth.users.raw_user_meta_data. Signups by channel are then a
 * plain query, e.g.
 *   select raw_user_meta_data->>'acquisition_utm_source', count(*)
 *   from auth.users group by 1;
 *
 * The campaign tags, click ids, the landing path and the capture time are
 * kept. Values are restricted to a short safe alphabet so nothing a link
 * author types can carry markup or personal data into the account record.
 * utm_* tags are lowercased. fbclid, gclid and rdt_cid (Reddit) keep their original case,
 * because Meta and Google match those strings exactly.
 */

export const FIRST_TOUCH_KEY = 'sp_first_touch_v1';
export const FIRST_LANDING_KEY = 'sp_first_landing_v1';
export const FIRST_TOUCH_COOKIE = 'sp_ft_v1';
export const FIRST_LANDING_COOKIE = 'sp_fl_v1';
export const FIRST_REF_KEY = 'sp_first_ref_v1';
export const FIRST_REF_COOKIE = 'sp_fr_v1';
export const UNLOCK_INTENT_KEY = 'sp_unlock_intent_v1';
const FIELDS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const CLICK_IDS = ['fbclid', 'gclid', 'rdt_cid'];
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const UNLOCK_INTENT_MAX_AGE_MS = 60 * 60 * 1000;

const SEO_SINGLE_PREFIXES = new Set([
  'tools',
  'learn',
  'features',
  'poker-rooms',
  'games',
  'research',
  'compare',
  'rules',
  'glossary',
  'freerolls',
  'guides',
  'club-commander',
  'daily-spot',
]);
const SEO_HUB_PREFIXES = new Set(['series', 'venues', 'poker-near-me']);
export const PUBLIC_LANDING_SINGLE_PREFIXES = new Set([
  ...SEO_SINGLE_PREFIXES,
  'poker-series',
  'daily-tournaments',
  'weekend-tournaments',
  'press',
  'facts',
  'authors',
  'es',
  'pt',
  'sitemap',
  'search',
  'join',
]);
export const PUBLIC_LANDING_HUB_PREFIXES = new Set([
  ...SEO_HUB_PREFIXES,
  'poker-academy',
  'daily-tournaments',
  'poker-series',
  'poker-tours',
  'events-calendar',
  'preflop-charts',
  'tournaments',
  'home-games',
  'reels',
  'wire',
  'magazine',
  'news',
  'article',
  'tours',
  'poker-tools',
  'training',
  'video-library',
]);
const SAFE_SEGMENT_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const SAFE_FIRST_SEGMENT_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const GOOGLE_HOST_RE = /^(?:(?:m|encrypted|search)\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/;
const ANDROID_GOOGLE_APP_RE = /^android-app:\/\/com\.google\.android\.googlequicksearchbox(?:\/|$)/i;

const AI_REFERRER_RULES = [
  { source: 'chatgpt', hosts: ['chatgpt.com', 'chat.openai.com'] },
  { source: 'perplexity', hosts: ['perplexity.ai', 'labs.perplexity.ai'] },
  { source: 'claude', hosts: ['claude.ai'] },
  { source: 'gemini', hosts: ['gemini.google.com', 'bard.google.com', 'aistudio.google.com'] },
  { source: 'copilot', hosts: ['copilot.microsoft.com', 'edgeservices.bing.com'] },
  { source: 'grok', hosts: ['grok.com', 'x.ai'] },
  { source: 'meta_ai', hosts: ['meta.ai'] },
  { source: 'you', hosts: ['you.com'] },
  { source: 'phind', hosts: ['phind.com'] },
  { source: 'kagi', hosts: ['kagi.com'] },
  { source: 'deepseek', hosts: ['chat.deepseek.com', 'deepseek.com'] },
  { source: 'mistral', hosts: ['chat.mistral.ai', 'mistral.ai'] },
];

const SEARCH_REFERRER_RULES = [
  { source: 'bing', hosts: ['bing.com'] },
  { source: 'duckduckgo', hosts: ['duckduckgo.com'] },
  { source: 'yahoo', hosts: ['search.yahoo.com'] },
  { source: 'brave', hosts: ['search.brave.com'] },
  { source: 'ecosia', hosts: ['ecosia.org'] },
];

// Links posted without utm tags still say where they came from. `reddit_organic`
// is deliberately not `reddit`: that exact token is owed the Reddit welcome chips
// (src/lib/growth/redditWelcome.mjs), which only a tagged campaign link may trigger.
const SOCIAL_REFERRER_RULES = [
  { source: 'facebook', hosts: ['facebook.com', 'fb.com', 'fb.me', 'messenger.com'] },
  { source: 'instagram', hosts: ['instagram.com'] },
  { source: 'threads', hosts: ['threads.net', 'threads.com'] },
  { source: 'x', hosts: ['t.co', 'twitter.com', 'x.com'] },
  { source: 'linkedin', hosts: ['linkedin.com', 'lnkd.in'] },
  { source: 'reddit_organic', hosts: ['reddit.com', 'redd.it'] },
  { source: 'youtube', hosts: ['youtube.com', 'youtu.be'] },
  { source: 'tiktok', hosts: ['tiktok.com'] },
  { source: 'telegram', hosts: ['t.me', 'telegram.org'] },
  { source: 'discord', hosts: ['discord.com', 'discordapp.com'] },
  { source: 'whatsapp', hosts: ['whatsapp.com', 'wa.me'] },
];
// In-app browsers on Android report the app, not a web address.
const SOCIAL_APP_RULES = [
  { source: 'facebook', app: 'com.facebook.' },
  { source: 'instagram', app: 'com.instagram.' },
  { source: 'x', app: 'com.twitter.' },
  { source: 'linkedin', app: 'com.linkedin.' },
  { source: 'reddit_organic', app: 'com.reddit.' },
];

// The site's own menu and footer links carry these tags for page counts. They say
// where on the site somebody clicked, never where they came from (2026-12-31).
export const OWN_LINK_SOURCE_RE = /^(?:world_hub|hub)_/;
// Sign-in screens a visit passes through on the way back. Nobody was sent here by one.
const SIGN_IN_HOSTS = ['accounts.google.com', 'accounts.youtube.com', 'appleid.apple.com'];
// Facebook's sign-in and Facebook itself share a host, so on the way back from any
// sign-in the referrer is not read at all.
const SIGN_IN_RETURN_RE = /^\/auth\/(?:callback|bridge)(?:\/|$)/;

function hostMatches(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

function classifyReferrer(referrer) {
  if (typeof referrer !== 'string') return null;
  const trimmed = referrer.trim();
  if (!trimmed) return null;

  if (ANDROID_GOOGLE_APP_RE.test(trimmed)) {
    return { utm_source: 'google', utm_medium: 'organic' };
  }
  const app = /^android-app:\/\/([a-z0-9._]+)/i.exec(trimmed)?.[1]?.toLowerCase();
  if (app) {
    const rule = SOCIAL_APP_RULES.find((r) => app.startsWith(r.app));
    return rule ? { utm_source: rule.source, utm_medium: 'social' } : null;
  }

  let host;
  try {
    host = new URL(trimmed).hostname.toLowerCase().replace(/^www\./, '');
  } catch (_) {
    return null;
  }
  if (!host || hostMatches(host, 'smarter.poker')) return null;

  for (const rule of AI_REFERRER_RULES) {
    if (rule.hosts.some((d) => hostMatches(host, d))) {
      return { utm_source: rule.source, utm_medium: 'ai_referral' };
    }
  }

  if (GOOGLE_HOST_RE.test(host)) {
    return { utm_source: 'google', utm_medium: 'organic' };
  }

  for (const rule of SEARCH_REFERRER_RULES) {
    if (rule.hosts.some((d) => hostMatches(host, d))) {
      return { utm_source: rule.source, utm_medium: 'organic' };
    }
  }

  for (const rule of SOCIAL_REFERRER_RULES) {
    if (rule.hosts.some((d) => hostMatches(host, d))) {
      return { utm_source: rule.source, utm_medium: 'social' };
    }
  }

  return null;
}

function isSafeSegment(seg, re = SAFE_SEGMENT_RE) {
  return typeof seg === 'string' && seg !== '.' && seg !== '..' && re.test(seg);
}

function isPublicLandingPath(pathname) {
  if (typeof pathname !== 'string') return false;
  const rawSegments = pathname.split('/').filter(Boolean);
  if (rawSegments.length === 0) return false;
  const first = rawSegments[0];
  if (PUBLIC_LANDING_SINGLE_PREFIXES.has(first)) return true;
  if (first === 'hub' && rawSegments.length >= 2 && PUBLIC_LANDING_HUB_PREFIXES.has(rawSegments[1])) {
    return true;
  }
  return false;
}

function sanitizeLandingPath(pathname) {
  if (typeof pathname !== 'string') return '/';
  const rawSegments = pathname.split('/').filter(Boolean);
  if (rawSegments.length === 0) return '/';
  const first = rawSegments[0];
  const isSeoSingle = PUBLIC_LANDING_SINGLE_PREFIXES.has(first);
  const isSeoHub = first === 'hub' && rawSegments.length >= 2 && PUBLIC_LANDING_HUB_PREFIXES.has(rawSegments[1]);
  if (first === 'join') return '/join';
  if (isSeoSingle || isSeoHub) {
    const kept = [];
    for (const seg of rawSegments.slice(0, 3)) {
      if (!isSafeSegment(seg, SAFE_SEGMENT_RE)) break;
      kept.push(seg);
    }
    return kept.length > 0 ? `/${kept.join('/')}` : '/';
  }
  return isSafeSegment(first, SAFE_FIRST_SEGMENT_RE) ? `/${first}` : '/';
}

export function cleanTag(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase().slice(0, 64);
  return /^[a-z0-9][a-z0-9._-]*$/.test(v) ? v : null;
}

/** Click ids stay case-sensitive and may be longer than a campaign tag. */
export function cleanClickId(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().slice(0, 256);
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) ? v : null;
}

function readCampaignFields(params, fields) {
  const out = {};
  for (const field of fields) {
    const value = cleanTag(params.get(field));
    if (value) out[field] = value;
  }
  return out;
}

function readClickIds(params) {
  const out = {};
  for (const field of CLICK_IDS) {
    const value = cleanClickId(params.get(field));
    if (value) out[field] = value;
  }
  return out;
}

function hasTouchSignal(record) {
  if (!record || typeof record !== 'object') return false;
  if (cleanTag(record.utm_source)) return true;
  for (const field of FIELDS) {
    if (cleanTag(record[field])) return true;
  }
  for (const field of CLICK_IDS) {
    if (cleanClickId(record[field])) return true;
  }
  return false;
}

/** Parse a location.search string (or organic/AI referrer) into a first-touch record, or null. */
export function parseFirstTouch(search, pathname, now = Date.now(), referrer = '') {
  let params;
  try {
    params = new URLSearchParams(search || '');
  } catch (_) {
    return null;
  }
  if (OWN_LINK_SOURCE_RE.test(cleanTag(params.get('utm_source')) || '')) {
    for (const field of FIELDS) params.delete(field);
  }
  if (SIGN_IN_RETURN_RE.test(pathname || '')) referrer = '';
  const source = cleanTag(params.get('utm_source'));
  let record;
  if (source) {
    record = { utm_source: source, ...readCampaignFields(params, FIELDS.slice(1)), ...readClickIds(params) };
  } else {
    // Facebook adds fbclid to every link it opens, even when the app hides the referrer.
    const inferred = classifyReferrer(referrer)
      || (cleanClickId(params.get('fbclid')) ? { utm_source: 'facebook', utm_medium: 'social' } : null);
    const extras = { ...readCampaignFields(params, ['utm_medium', 'utm_term', 'utm_content', 'utm_campaign']), ...readClickIds(params) };
    if (inferred) {
      record = { ...extras, utm_source: inferred.utm_source, utm_medium: inferred.utm_medium };
    } else if (extras.utm_medium || extras.utm_term || extras.utm_content || extras.utm_campaign || extras.fbclid || extras.gclid || extras.rdt_cid) {
      record = extras;
    } else {
      return null;
    }
  }
  // Keep public SEO slugs (up to 3 clean segments) while restricting private
  // paths like /hub/club-arena/invite/* to a single segment so invite codes,
  // usernames and club ids are never stored in attribution.
  record.landing_path = sanitizeLandingPath(pathname);
  record.captured_at = new Date(now).toISOString();
  return record;
}

function readStored(storage, now) {
  try {
    const raw = storage.getItem(FIRST_TOUCH_KEY);
    if (!raw) return null;
    const rec = JSON.parse(raw);
    if (!hasTouchSignal(rec) || OWN_LINK_SOURCE_RE.test(rec.utm_source || '')) return null;
    const captured = Date.parse(rec.captured_at || '');
    if (!Number.isFinite(captured) || now - captured > MAX_AGE_MS) return null;
    return {
      ...rec,
      landing_path: sanitizeLandingPath(rec.landing_path),
    };
  } catch (_) {
    return null;
  }
}

function readStoredLanding(storage, now) {
  try {
    const raw = storage.getItem(FIRST_LANDING_KEY);
    if (!raw) return null;
    const rec = JSON.parse(raw);
    if (!rec || typeof rec.landing_path !== 'string' || !rec.landing_path.startsWith('/')) return null;
    const captured = Date.parse(rec.captured_at || '');
    if (!Number.isFinite(captured) || now - captured > MAX_AGE_MS) return null;
    const safePath = sanitizeLandingPath(rec.landing_path);
    return { landing_path: safePath, captured_at: rec.captured_at };
  } catch (_) {
    return null;
  }
}

/** Record recent SEO unlock intent (1-hour TTL, clean tag sanitization). */
export function recordUnlockIntent(
  { unlockKey = '', source = '', experimentVariant = '', aiEngine = '' } = {},
  win = typeof window !== 'undefined' ? window : undefined,
  now = Date.now(),
) {
  try {
    if (!win || !win.localStorage) return null;
    const rec = {};
    const cleanUnlock = cleanTag(unlockKey);
    const cleanSource = cleanTag(source);
    const cleanVariant = cleanTag(experimentVariant);
    const cleanAi = cleanTag(aiEngine);
    if (cleanUnlock) rec.unlock_key = cleanUnlock;
    if (cleanSource) rec.seo_source = cleanSource;
    if (cleanVariant) rec.experiment_variant = cleanVariant;
    if (cleanAi) rec.acquisition_ai_engine = cleanAi;
    if (Object.keys(rec).length === 0) return null;
    rec.captured_at = new Date(now).toISOString();
    win.localStorage.setItem(UNLOCK_INTENT_KEY, JSON.stringify(rec));
    return rec;
  } catch (_) {
    return null;
  }
}

/** Read unexpired SEO unlock intent (1-hour TTL). */
export function readUnlockIntent(
  win = typeof window !== 'undefined' ? window : undefined,
  now = Date.now(),
) {
  try {
    if (!win || !win.localStorage) return null;
    const raw = win.localStorage.getItem(UNLOCK_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const captured = Date.parse(parsed.captured_at || '');
    if (!Number.isFinite(captured) || now - captured > UNLOCK_INTENT_MAX_AGE_MS || captured - now > FIRST_SIGN_IN_SKEW_MS) {
      return null;
    }
    const out = {};
    const unlockKey = cleanTag(parsed.unlock_key);
    const seoSource = cleanTag(parsed.seo_source);
    const experimentVariant = cleanTag(parsed.experiment_variant);
    const aiEngine = cleanTag(parsed.acquisition_ai_engine);
    if (unlockKey) out.unlock_key = unlockKey;
    if (seoSource) out.seo_source = seoSource;
    if (experimentVariant) out.experiment_variant = experimentVariant;
    if (aiEngine) out.acquisition_ai_engine = aiEngine;
    return Object.keys(out).length > 0 ? out : null;
  } catch (_) {
    return null;
  }
}

function writeFirstPartyCookie(win, name, payload) {
  try {
    if (!win?.document || typeof win.document.cookie !== 'string') return;
    const encoded = encodeURIComponent(JSON.stringify(payload));
    if (encoded.length > 1500) return;
    const isHttps = String(win.location?.protocol || '').toLowerCase() === 'https:';
    win.document.cookie = `${name}=${encoded}; Max-Age=${COOKIE_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${isHttps ? '; Secure' : ''}`;
  } catch (_) {
    // Cookie writes unavailable
  }
}

function readFirstPartyCookieJson(win, name) {
  try {
    const cookieStr = typeof win?.document?.cookie === 'string' ? win.document.cookie : '';
    if (!cookieStr) return null;
    const re = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`);
    const match = re.exec(cookieStr);
    if (!match || !match[1]) return null;
    const parsed = JSON.parse(decodeURIComponent(match[1]));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

function readStoredCookie(win, now) {
  const rec = readFirstPartyCookieJson(win, FIRST_TOUCH_COOKIE);
  if (!rec || !hasTouchSignal(rec) || OWN_LINK_SOURCE_RE.test(rec.utm_source || '')) return null;
  const captured = Date.parse(rec.captured_at || '');
  if (!Number.isFinite(captured) || now - captured > MAX_AGE_MS) return null;
  return {
    ...rec,
    landing_path: sanitizeLandingPath(rec.landing_path),
  };
}

function readStoredLandingCookie(win, now) {
  const rec = readFirstPartyCookieJson(win, FIRST_LANDING_COOKIE);
  if (!rec || typeof rec.landing_path !== 'string' || !rec.landing_path.startsWith('/')) return null;
  const captured = Date.parse(rec.captured_at || '');
  if (!Number.isFinite(captured) || now - captured > MAX_AGE_MS) return null;
  return { landing_path: sanitizeLandingPath(rec.landing_path), captured_at: rec.captured_at };
}

function cleanRefCode(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const code = String(value).trim().toUpperCase();
  if (/^[0-9]{1,9}$/.test(code) && Number(code) > 0) return String(Number(code));
  if (/^[A-Z0-9]{1,16}-[A-Z0-9]{1,16}$/.test(code)) return code;
  return null;
}

function refFromLocation(win) {
  try {
    const params = new URLSearchParams(win.location?.search || '');
    const fromQuery = cleanRefCode(params.get('ref'));
    if (fromQuery) return fromQuery;
    const path = String(win.location?.pathname || '');
    const join = /^\/join\/([^/?#]+)/.exec(path);
    if (join) return cleanRefCode(decodeURIComponent(join[1]));
  } catch (_) { /* ignore */ }
  return null;
}

function referrerHost(referrer) {
  if (typeof referrer !== 'string' || !referrer.trim()) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
    if (!host || hostMatches(host, 'smarter.poker') || SIGN_IN_HOSTS.includes(host)) return null;
    return host.slice(0, 80);
  } catch (_) {
    return null;
  }
}

// In-app browsers and private windows can refuse localStorage, by throwing on the
// property itself or on a write. Until 2026-12-31 that stopped the cookie copy from
// being written too, and the signup had no landing page at all.
const NO_STORAGE = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
function storageOf(win) {
  try { return win.localStorage || NO_STORAGE; } catch (_) { return NO_STORAGE; }
}
function keep(win, key, cookie, rec) {
  try { storageOf(win).setItem(key, JSON.stringify(rec)); } catch (_) { /* the cookie still holds it */ }
  writeFirstPartyCookie(win, cookie, rec);
}

/** The first invite code and the first outside site, each kept once; a later link never replaces either. */
function rememberFirstRef(win, now) {
  const clean = (rec) => ({ ref_code: cleanRefCode(rec?.ref_code), referrer_host: rec?.referrer_host || null });
  let kept = clean(null);
  try { kept = clean(JSON.parse(storageOf(win).getItem(FIRST_REF_KEY))); } catch (_) { /* ignore */ }
  if (!kept.ref_code && !kept.referrer_host) kept = clean(readFirstPartyCookieJson(win, FIRST_REF_COOKIE));
  const next = {
    ref_code: kept.ref_code || refFromLocation(win),
    referrer_host: kept.referrer_host
      || (SIGN_IN_RETURN_RE.test(win.location?.pathname || '') ? null : referrerHost(win.document?.referrer)),
  };
  if (!next.ref_code && !next.referrer_host) return null;
  if (next.ref_code !== kept.ref_code || next.referrer_host !== kept.referrer_host) {
    keep(win, FIRST_REF_KEY, FIRST_REF_COOKIE, { ...next, captured_at: new Date(now).toISOString() });
  }
  return next;
}

/** Record the first tagged or organic/AI landing. Never overwrites an unexpired record. */
export function recordFirstTouch(win = typeof window !== 'undefined' ? window : undefined, now = Date.now()) {
  try {
    if (!win || !win.location) return null;
    const storage = storageOf(win);
    rememberFirstRef(win, now);
    // Always capture where the visit began, even with no utm tag and no referrer
    // (typed address, iOS Safari, Google App, dark social). Every path is kept as
    // sanitizeLandingPath leaves it: public pages whole, anything else as its
    // first segment, so an invite code or username is never stored. A public
    // page seen later replaces the home page or a private first segment once,
    // because that page is what earned the signup.
    const stored = readStoredLanding(storage, now) || readStoredLandingCookie(win, now);
    const isPublic = isPublicLandingPath(win.location.pathname);
    if (!stored || (isPublic && !isPublicLandingPath(stored.landing_path))) {
      const landingRec = {
        landing_path: sanitizeLandingPath(win.location.pathname),
        captured_at: new Date(now).toISOString(),
      };
      keep(win, FIRST_LANDING_KEY, FIRST_LANDING_COOKIE, landingRec);
    }
    const existing = readStored(storage, now) || readStoredCookie(win, now);
    if (existing) return existing;
    const rec = parseFirstTouch(win.location.search, win.location.pathname, now, win.document?.referrer);
    if (rec) {
      keep(win, FIRST_TOUCH_KEY, FIRST_TOUCH_COOKIE, rec);
    }
    return rec;
  } catch (_) {
    return null;
  }
}

function readMetaAttrCookieFallback(win, now) {
  try {
    const cookieStr = typeof win?.document?.cookie === 'string' ? win.document.cookie : '';
    if (!cookieStr) return null;
    const match = /(?:^|;\s*)sp_meta_attr=([^;]+)/.exec(cookieStr);
    if (!match || !match[1]) return null;
    const parsed = JSON.parse(decodeURIComponent(match[1]));
    if (!parsed || typeof parsed !== 'object') return null;
    const rec = {};
    const utmSource = cleanTag(parsed.utmSource || parsed.utm_source);
    const utmMedium = cleanTag(parsed.utmMedium || parsed.utm_medium);
    const utmCampaign = cleanTag(parsed.utmCampaign || parsed.utm_campaign);
    const utmContent = cleanTag(parsed.utmContent || parsed.utm_content);
    const utmTerm = cleanTag(parsed.utmTerm || parsed.utm_term);
    const fbclid = cleanClickId(parsed.fbclid);
    if (utmSource) rec.utm_source = utmSource;
    if (utmMedium) rec.utm_medium = utmMedium;
    if (utmCampaign) rec.utm_campaign = utmCampaign;
    if (utmContent) rec.utm_content = utmContent;
    if (utmTerm) rec.utm_term = utmTerm;
    if (fbclid) {
      rec.fbclid = fbclid;
      if (!rec.utm_source) rec.utm_source = 'facebook';
      if (!rec.utm_medium) rec.utm_medium = 'social';
    }
    if (!hasTouchSignal(rec)) return null;
    rec.landing_path = sanitizeLandingPath(win.location?.pathname || '/i');
    rec.captured_at = parsed.ts ? new Date(Number(parsed.ts)).toISOString() : new Date(now).toISOString();
    return rec;
  } catch (_) {
    return null;
  }
}

/** Metadata keys merged into supabase.auth.signUp options.data. */
export function firstTouchMetadata(win = typeof window !== 'undefined' ? window : undefined, now = Date.now()) {
  try {
    if (!win) return {};
    const storage = storageOf(win);
    const rec =
      readStored(storage, now) ||
      parseFirstTouch(win.location?.search, win.location?.pathname, now, win.document?.referrer) ||
      readStoredCookie(win, now) ||
      readMetaAttrCookieFallback(win, now);
    const landing = readStoredLanding(storage, now) || readStoredLandingCookie(win, now);
    const unlock = readUnlockIntent(win, now);
    const out = {};
    if (rec) {
      for (const f of FIELDS) if (cleanTag(rec[f])) out[`acquisition_${f}`] = cleanTag(rec[f]);
      for (const f of CLICK_IDS) if (cleanClickId(rec[f])) out[`acquisition_${f}`] = cleanClickId(rec[f]);
      const recPath = sanitizeLandingPath(rec.landing_path);
      out.acquisition_landing_path =
        (recPath === '/auth' || recPath === '/') && landing?.landing_path
          ? landing.landing_path
          : recPath;
      out.acquisition_captured_at = rec.captured_at;
    } else if (landing?.landing_path) {
      out.acquisition_landing_path = landing.landing_path;
    }
    if (unlock) {
      if (unlock.unlock_key) out.unlock_key = unlock.unlock_key;
      if (unlock.seo_source) out.seo_source = unlock.seo_source;
      if (unlock.experiment_variant) out.experiment_variant = unlock.experiment_variant;
      if (unlock.acquisition_ai_engine) out.acquisition_ai_engine = unlock.acquisition_ai_engine;
    }
    const firstRef = rememberFirstRef(win, now);
    if (firstRef?.ref_code) out.acquisition_ref_code = firstRef.ref_code;
    if (firstRef?.referrer_host) out.acquisition_referrer = firstRef.referrer_host;
    return out;
  } catch (_) {
    return {};
  }
}

const NEW_ACCOUNT_WINDOW_MS = 10 * 60 * 1000;
const FIRST_SIGN_IN_SKEW_MS = 60 * 1000;
export const OAUTH_INTENT_KEY = 'sp_oauth_attribution_intent_v1';
const OAUTH_INTENT_MAX_AGE_MS = 60 * 60 * 1000;
const NONCE_RE = /^[a-f0-9]{32}$/;
const ATTRIBUTION_PAYLOAD_KEYS = [
  'acquisition_utm_source',
  'acquisition_utm_medium',
  'acquisition_utm_campaign',
  'acquisition_utm_term',
  'acquisition_utm_content',
  'acquisition_fbclid',
  'acquisition_gclid',
  'acquisition_rdt_cid',
  'acquisition_landing_path',
  'unlock_key',
  'seo_source',
  'experiment_variant',
  'acquisition_ai_engine',
];

/** Return true when metadata contains at least one non-empty attribution signal. */
export function hasAttributionPayload(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return false;
  for (const key of ATTRIBUTION_PAYLOAD_KEYS) {
    const value = meta[key];
    if (typeof value === 'string' && value.trim().length > 0) return true;
  }
  return false;
}

function newNonce(win) {
  const bytes = new Uint8Array(16);
  const c = (win && win.crypto) || globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') return null;
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Called by the sign-up and login pages immediately before
 * supabase.auth.signInWithOAuth. When this browser holds any attribution signal
 * (UTM/referrer, dark-social landing path, or recent unlock intent), it stores
 * a single-use random nonce and returns it; the page appends it to the OAuth
 * redirectTo as `attr`. Returns null when there is no attribution to bind.
 */
export function beginOAuthAttribution(win = typeof window !== 'undefined' ? window : undefined, now = Date.now()) {
  try {
    if (!win || !win.localStorage) return null;
    if (!hasAttributionPayload(firstTouchMetadata(win, now))) return null;
    const nonce = newNonce(win);
    if (!nonce) return null;
    win.localStorage.setItem(OAUTH_INTENT_KEY, JSON.stringify({ nonce, started_at: new Date(now).toISOString() }));
    return nonce;
  } catch (_) {
    return null;
  }
}

/** Append the attribution nonce to an OAuth redirect URL. */
export function withAttributionNonce(url, nonce) {
  if (!nonce || !NONCE_RE.test(nonce)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}attr=${nonce}`;
}

function consumeIntent(win) {
  try {
    const raw = win.localStorage.getItem(OAUTH_INTENT_KEY);
    win.localStorage.removeItem(OAUTH_INTENT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

/**
 * Google (OAuth) sign-ups never pass through supabase.auth.signUp, so the auth
 * callback writes their attribution. It returns metadata ONLY when:
 *   - FLOW BINDING (exact): the callback URL carries `attr` equal to the
 *     single-use nonce this browser stored when it started this OAuth flow,
 *     within the last hour. The stored nonce is consumed on the first callback,
 *     so a retry, another tab, another browser, an ordinary login started
 *     elsewhere, or an older flow can never attach the campaign.
 *   - NEW ACCOUNT (timing heuristic): the provider is not email, and
 *     last_sign_in_at is within 60 s of created_at with the account under
 *     10 minutes old, which is how GoTrue stamps the sign-in that creates an
 *     OAuth user; every later sign-in moves last_sign_in_at.
 *   - No attribution is recorded yet.
 * Limits are documented in AGENTS.md: the newness test is a heuristic, and the
 * campaign itself is the browser's first tagged landing (first-touch model).
 */
export function attributionForNewAccount(user, win = typeof window !== 'undefined' ? window : undefined, now = Date.now(), urlNonce = null) {
  if (!win || !win.localStorage) return null;
  if (!user || typeof user !== 'object') return null;
  if (typeof urlNonce !== 'string' || !NONCE_RE.test(urlNonce)) return null;
  let intent = null;
  try {
    const raw = win.localStorage.getItem(OAUTH_INTENT_KEY);
    intent = raw ? JSON.parse(raw) : null;
  } catch (_) {
    intent = null;
  }
  if (!intent || intent.nonce !== urlNonce) {
    // Only remove corrupted/expired intents; preserve another active tab's nonce.
    const staleStarted = Date.parse(intent?.started_at || '');
    if (!intent || !Number.isFinite(staleStarted) || now - staleStarted > OAUTH_INTENT_MAX_AGE_MS) {
      consumeIntent(win);
    }
    return null;
  }
  consumeIntent(win);
  const started = Date.parse(intent.started_at || '');
  if (!Number.isFinite(started) || now - started > OAUTH_INTENT_MAX_AGE_MS || started - now > FIRST_SIGN_IN_SKEW_MS) return null;
  if (user.user_metadata && (user.user_metadata.acquisition_utm_source || user.user_metadata.acquisition_landing_path)) return null;
  const provider = (user.app_metadata && user.app_metadata.provider) || '';
  if (!provider || provider === 'email' || provider === 'phone') return null;
  const created = Date.parse(user.created_at || '');
  const signedIn = Date.parse(user.last_sign_in_at || '');
  if (!Number.isFinite(created) || !Number.isFinite(signedIn)) return null;
  if (Math.abs(signedIn - created) > FIRST_SIGN_IN_SKEW_MS) return null;
  if (created + FIRST_SIGN_IN_SKEW_MS < started) return null;
  if (now - created > NEW_ACCOUNT_WINDOW_MS || created - now > FIRST_SIGN_IN_SKEW_MS) return null;
  const meta = firstTouchMetadata(win, now);
  return hasAttributionPayload(meta) ? meta : null;
}
