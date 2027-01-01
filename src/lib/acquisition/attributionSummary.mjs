/**
 * Zero-PII Organic SEO & Conversion Funnel Signup Attribution Summary.
 *
 * Classifies Supabase Auth signup metadata (`raw_user_meta_data` or `user_metadata`)
 * into six acquisition channels, separates OAuth (`google`, `facebook`) from `email`,
 * and aggregates top landing pages and unlock gates strictly as aggregate counts.
 *
 * Privacy guarantee: emails, names, user IDs, phone numbers, invite codes, and
 * arbitrary untrusted strings are NEVER emitted in the returned summary.
 */

import { OWN_LINK_SOURCE_RE, PUBLIC_LANDING_HUB_PREFIXES, PUBLIC_LANDING_SINGLE_PREFIXES } from './firstTouch.mjs';

export const ATTRIBUTION_CHANNELS = Object.freeze([
  'organic_google',
  'organic_bing',
  'organic_ai',
  'referral',
  'paid_or_utm',
  'direct',
]);

const AI_ENGINE_ALIASES = Object.freeze({
  chatgpt: 'chatgpt',
  'chatgpt.com': 'chatgpt',
  openai: 'chatgpt',
  perplexity: 'perplexity',
  'perplexity.ai': 'perplexity',
  claude: 'claude',
  'claude.ai': 'claude',
  anthropic: 'claude',
  gemini: 'gemini',
  'gemini.google.com': 'gemini',
  bard: 'gemini',
  copilot: 'copilot',
  'copilot.microsoft.com': 'copilot',
  grok: 'grok',
  'grok.com': 'grok',
  xai: 'grok',
  meta_ai: 'meta_ai',
  'meta-ai': 'meta_ai',
  'meta.ai': 'meta_ai',
  you: 'you',
  'you.com': 'you',
  youcom: 'you',
  phind: 'phind',
  'phind.com': 'phind',
  kagi: 'kagi',
  'kagi.com': 'kagi',
  deepseek: 'deepseek',
  'deepseek.com': 'deepseek',
  mistral: 'mistral',
  'mistral.ai': 'mistral',
  ai_search: 'other_ai',
});

const AI_HOST_RULES = Object.freeze([
  { engine: 'chatgpt', hosts: ['chatgpt.com', 'chat.openai.com'] },
  { engine: 'perplexity', hosts: ['perplexity.ai', 'labs.perplexity.ai'] },
  { engine: 'claude', hosts: ['claude.ai'] },
  { engine: 'gemini', hosts: ['gemini.google.com', 'bard.google.com', 'aistudio.google.com'] },
  { engine: 'copilot', hosts: ['copilot.microsoft.com', 'edgeservices.bing.com'] },
  { engine: 'grok', hosts: ['grok.com', 'x.ai'] },
  { engine: 'meta_ai', hosts: ['meta.ai'] },
  { engine: 'you', hosts: ['you.com'] },
  { engine: 'phind', hosts: ['phind.com'] },
  { engine: 'kagi', hosts: ['kagi.com'] },
  { engine: 'deepseek', hosts: ['chat.deepseek.com', 'deepseek.com'] },
  { engine: 'mistral', hosts: ['chat.mistral.ai', 'mistral.ai'] },
]);

const PAID_MEDIUMS = new Set([
  'cpc',
  'ppc',
  'paid',
  'paid_search',
  'paid_social',
  'display',
  'banner',
  'cpm',
  'ad',
  'ads',
  'sponsored',
  'affiliate',
]);

const OTHER_ORGANIC_SEARCH_SOURCES = new Set([
  'duckduckgo',
  'yahoo',
  'brave',
  'ecosia',
]);

const GOOGLE_HOST_RE = /^(?:(?:m|encrypted|search)\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/;
const BING_HOST_RE = /^(?:(?:www|m|cn)\.)?bing\.com$/;
// The pages we record a landing for are the pages we report. A second, shorter list here
// turned every signup that started on a news story into "/hub" (2026-12-18).
const SEO_SINGLE_PREFIXES = new Set([...PUBLIC_LANDING_SINGLE_PREFIXES, 'freerolls']);
const SEO_HUB_PREFIXES = PUBLIC_LANDING_HUB_PREFIXES;
const SAFE_SEGMENT_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const SAFE_FIRST_SEGMENT_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const SAFE_UNLOCK_KEY_RE = /^[a-z0-9][a-z0-9._:-]{0,63}$/;
const SAFE_EXPERIMENT_VARIANT_RE = /^[a-z0-9][a-z0-9._-]{0,47}$/;
const UUID_LIKE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanLower(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
}

function hostMatches(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

function parseReferrerHost(referrer) {
  if (typeof referrer !== 'string' || !referrer.trim()) return '';
  const trimmed = referrer.trim();
  if (/^android-app:\/\/com\.google\.android\.googlequicksearchbox(?:\/|$)/i.test(trimmed)) {
    return 'google.com';
  }
  try {
    return new URL(trimmed).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function detectAiEngineFromHost(host) {
  if (!host) return null;
  for (const rule of AI_HOST_RULES) {
    if (rule.hosts.some((domain) => hostMatches(host, domain))) {
      return rule.engine;
    }
  }
  return null;
}

function extractUserMeta(user) {
  if (!user || typeof user !== 'object') return {};
  const rawMeta =
    user.raw_user_meta_data && typeof user.raw_user_meta_data === 'object'
      ? user.raw_user_meta_data
      : null;
  const userMeta =
    user.user_metadata && typeof user.user_metadata === 'object'
      ? user.user_metadata
      : null;
  if (rawMeta && userMeta) {
    return { ...userMeta, ...rawMeta };
  }
  return rawMeta || userMeta || {};
}

function extractAppMeta(user) {
  if (!user || typeof user !== 'object') return {};
  const rawApp =
    user.raw_app_meta_data && typeof user.raw_app_meta_data === 'object'
      ? user.raw_app_meta_data
      : null;
  const appMeta =
    user.app_metadata && typeof user.app_metadata === 'object'
      ? user.app_metadata
      : null;
  if (rawApp && appMeta) {
    return { ...appMeta, ...rawApp };
  }
  return rawApp || appMeta || {};
}

export function sanitizeAttributionLandingPath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const stripped = rawPath.trim().split(/[?#]/)[0];
  if (!stripped || !stripped.startsWith('/')) return null;
  if (stripped.includes('@') || stripped.includes('..')) return null;
  const segments = stripped.split('/').filter(Boolean);
  if (segments.length === 0) return '/';
  const first = segments[0];
  if (UUID_LIKE_RE.test(first)) return null;
  const isSeoSingle = SEO_SINGLE_PREFIXES.has(first);
  const isSeoHub = first === 'hub' && segments.length >= 2 && SEO_HUB_PREFIXES.has(segments[1]);
  if (isSeoSingle || isSeoHub) {
    const kept = [];
    for (const seg of segments.slice(0, 3)) {
      if (!SAFE_SEGMENT_RE.test(seg) || seg === '.' || seg === '..' || UUID_LIKE_RE.test(seg)) break;
      kept.push(seg);
    }
    return kept.length > 0 ? `/${kept.join('/')}` : '/';
  }
  if (!SAFE_FIRST_SEGMENT_RE.test(first) || first === '.' || first === '..') return null;
  return `/${first}`;
}

export function sanitizeAttributionUnlockKey(rawKey) {
  if (typeof rawKey !== 'string') return null;
  const cleaned = rawKey.trim().toLowerCase();
  if (!cleaned || cleaned.includes('@') || UUID_LIKE_RE.test(cleaned)) return null;
  return SAFE_UNLOCK_KEY_RE.test(cleaned) ? cleaned : null;
}

const ATTRIBUTION_SOURCE_ALIASES = Object.freeze({
  fb: 'facebook',
  fb_ig: 'facebook',
  'fb-ig': 'facebook',
  meta_fb: 'facebook',
  ig: 'instagram',
  insta: 'instagram',
  yt: 'youtube',
  twitter: 'x',
});

/**
 * Canonicalize common paid/social UTM source shorthand (`fb` -> `facebook`,
 * `ig` -> `instagram`, etc.) so `/api/health/signup` and `/admin/signup-health`
 * never split one platform into duplicate rows. Leaves `button: ...` untouched.
 */
export function canonicalizeAttributionSource(raw) {
  if (typeof raw !== 'string') return '';
  const name = raw.trim().toLowerCase();
  if (!name) return '';
  if (name.startsWith('button: ')) return name;
  return ATTRIBUTION_SOURCE_ALIASES[name] || name;
}

export function sanitizeAttributionExperimentVariant(rawVariant) {
  if (typeof rawVariant !== 'string') return null;
  const cleaned = rawVariant.trim().toLowerCase();
  if (!cleaned || cleaned.includes('@') || UUID_LIKE_RE.test(cleaned)) return null;
  return SAFE_EXPERIMENT_VARIANT_RE.test(cleaned) ? cleaned : null;
}

/**
 * Classify a single user's metadata into one of the 6 canonical channels:
 *   organic_google | organic_bing | organic_ai | referral | paid_or_utm | direct
 */
export function classifySignupChannel(meta = {}) {
  const m = meta && typeof meta === 'object' ? meta : {};
  // Tags on the site's own menu links are where somebody clicked, not where they came
  // from. Accounts made before 2026-12-31 still carry them.
  const ownLink = OWN_LINK_SOURCE_RE.test(cleanLower(m.acquisition_utm_source || m.utm_source || ''));
  const utm = (name) => (ownLink ? '' : cleanLower(m[`acquisition_utm_${name}`] || m[`utm_${name}`] || ''));
  const utmSource = utm('source');
  const utmMedium = utm('medium');
  const utmCampaign = utm('campaign');
  const signupSource = cleanLower(m.signup_source || '');
  const aiEngineTag = cleanLower(m.acquisition_ai_engine || m.ai_engine || '');
  const referrerHost = parseReferrerHost(m.acquisition_referrer || m.referrer || '');
  const hasPlayerReferral = Boolean(
    cleanLower(String(m.referral_player_number || '')) ||
      cleanLower(String(m.referred_by || '')) ||
      cleanLower(String(m.club_invite_code || '')),
  );

  // Explicit paid/ad mediums always classify as paid_or_utm even if source is google/bing.
  if (utmMedium && PAID_MEDIUMS.has(utmMedium)) {
    return { channel: 'paid_or_utm', aiEngine: null };
  }

  // AI search / answer-engine referrals take precedence over generic Google/Bing matching.
  const mappedAiSource = AI_ENGINE_ALIASES[utmSource] || AI_ENGINE_ALIASES[aiEngineTag] || null;
  const hostAiEngine = detectAiEngineFromHost(referrerHost);
  if (
    utmMedium === 'ai_referral' ||
    utmMedium === 'ai' ||
    utmMedium === 'geo' ||
    mappedAiSource ||
    hostAiEngine
  ) {
    return {
      channel: 'organic_ai',
      aiEngine: mappedAiSource || hostAiEngine || 'other_ai',
    };
  }

  // Organic Google search.
  const isGoogleSource = utmSource === 'google' || GOOGLE_HOST_RE.test(utmSource);
  if (isGoogleSource && (!utmMedium || utmMedium === 'organic' || utmMedium === 'seo')) {
    return { channel: 'organic_google', aiEngine: null };
  }
  if (!utmSource && GOOGLE_HOST_RE.test(referrerHost)) {
    return { channel: 'organic_google', aiEngine: null };
  }

  // Organic Bing search.
  const isBingSource = utmSource === 'bing' || BING_HOST_RE.test(utmSource);
  if (isBingSource && (!utmMedium || utmMedium === 'organic' || utmMedium === 'seo')) {
    return { channel: 'organic_bing', aiEngine: null };
  }
  if (!utmSource && BING_HOST_RE.test(referrerHost)) {
    return { channel: 'organic_bing', aiEngine: null };
  }

  // Non-Google/Bing organic search or explicit referral medium.
  if (utmMedium === 'referral') {
    return { channel: 'referral', aiEngine: null };
  }
  if (utmMedium === 'organic' && OTHER_ORGANIC_SEARCH_SOURCES.has(utmSource)) {
    return { channel: 'referral', aiEngine: null };
  }

  // A plain link someone followed from Facebook, X or the like. firstTouch.mjs names the site for
  // us; with no campaign on it, nobody ran anything, so it is a referral and not a campaign.
  if (utmMedium === 'social' && !utmCampaign) {
    return { channel: 'referral', aiEngine: null };
  }

  // Explicit UTM campaign tags (social, newsletter, reddit, linkedin, etc.).
  if (utmSource || utmMedium || utmCampaign) {
    return { channel: 'paid_or_utm', aiEngine: null };
  }

  // Player / club referrals or external non-smarter.poker web referrals.
  if (
    hasPlayerReferral ||
    signupSource === 'referral' ||
    (referrerHost && !hostMatches(referrerHost, 'smarter.poker'))
  ) {
    return { channel: 'referral', aiEngine: null };
  }

  return { channel: 'direct', aiEngine: null };
}

function resolveAuthProvider(user) {
  const appMeta = extractAppMeta(user);
  const directProvider = cleanLower(appMeta.provider || '');
  if (directProvider) return directProvider;

  if (Array.isArray(appMeta.providers) && appMeta.providers.length > 0) {
    const first = cleanLower(appMeta.providers[0]);
    if (first) return first;
  }

  if (Array.isArray(user?.identities) && user.identities.length > 0) {
    const firstIdentity = cleanLower(user.identities[0]?.provider || '');
    if (firstIdentity) return firstIdentity;
  }

  return 'email';
}

function topEntries(countsMap, keyName, limit = 10) {
  return [...countsMap.entries()]
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .slice(0, limit)
    .map(([label, count]) => ({ [keyName]: label, count }));
}

/**
 * Pure, zero-PII signup attribution aggregator.
 * Accepts an array of Supabase Auth users (either `user_metadata` or `raw_user_meta_data`).
 */
export function summarizeSignupAttribution(users, options = {}) {
  const list = Array.isArray(users) ? users : [];
  const topLimit =
    Number.isInteger(options.topLimit) && options.topLimit > 0 ? options.topLimit : 10;

  const channels = {
    organic_google: 0,
    organic_bing: 0,
    organic_ai: 0,
    referral: 0,
    paid_or_utm: 0,
    direct: 0,
  };

  const providers = {
    google: 0,
    facebook: 0,
    email: 0,
    other: 0,
    oauth_total: 0,
  };

  const aiEngines = {};
  const experimentVariants = {
    'control-gto': 0,
    'welcome-vip-500': 0,
  };
  const landingCounts = new Map();
  const unlockCounts = new Map();
  const sourceCounts = new Map();

  let totalSignups = 0;

  for (const user of list) {
    if (!user || typeof user !== 'object') continue;
    totalSignups += 1;

    const meta = extractUserMeta(user);
    const { channel, aiEngine } = classifySignupChannel(meta);
    channels[channel] = (channels[channel] || 0) + 1;

    if (aiEngine) {
      aiEngines[aiEngine] = (aiEngines[aiEngine] || 0) + 1;
    }

    const experimentVariant = sanitizeAttributionExperimentVariant(
      meta.experiment_variant || meta.acquisition_experiment_variant || meta.seo_experiment_variant || '',
    );
    if (experimentVariant) {
      experimentVariants[experimentVariant] = (experimentVariants[experimentVariant] || 0) + 1;
    }

    const provider = resolveAuthProvider(user);
    if (provider === 'google') {
      providers.google += 1;
      providers.oauth_total += 1;
    } else if (provider === 'facebook') {
      providers.facebook += 1;
      providers.oauth_total += 1;
    } else if (provider === 'email') {
      providers.email += 1;
    } else {
      providers.other += 1;
      if (provider !== 'phone') {
        providers.oauth_total += 1;
      }
    }

    // The site or campaign they came from, then the sign-up button they used.
    for (const label of [meta.acquisition_utm_source || meta.utm_source, meta.seo_source && `button: ${meta.seo_source}`]) {
      const name = canonicalizeAttributionSource(label);
      const tag = name.replace(/^button: /, '');
      if (!sanitizeAttributionUnlockKey(tag)) continue;
      sourceCounts.set(name, (sourceCounts.get(name) || 0) + 1);
    }

    const landingPath = sanitizeAttributionLandingPath(
      meta.acquisition_landing_path || meta.landing_path || '',
    );
    if (landingPath) {
      landingCounts.set(landingPath, (landingCounts.get(landingPath) || 0) + 1);
    }

    const unlockKey = sanitizeAttributionUnlockKey(
      meta.unlock_key || meta.acquisition_unlock_key || meta.seo_unlock_key || '',
    );
    if (unlockKey) {
      unlockCounts.set(unlockKey, (unlockCounts.get(unlockKey) || 0) + 1);
    }
  }

  return {
    totalSignups,
    channels,
    providers,
    aiEngines,
    experimentVariants,
    landingPages: topEntries(landingCounts, 'path', topLimit),
    sources: topEntries(sourceCounts, 'source', topLimit),
    unlockKeys: topEntries(unlockCounts, 'key', topLimit),
  };
}

const INTERNAL_SYNTHETIC_DOMAIN_RE = /@([a-z0-9-]+\.)*(smarter\.poker|pepnationlab\.com|bekavactrading\.com)$/i;
const EXAMPLE_RESERVED_DOMAIN_RE = /@example\.(com|org|net)$/i;
const SYNTHETIC_LOCAL_EXAMPLE_RE = /^(qa\.|qa-|test[._-]|pnm-|smoke[._-]|zz\d)/i;
const SYNTHETIC_UNAME_RE = /^(deleted-|crest_cert_|postdeploy|certpost|reels_qa|trivia_canary|codex-|probe_|synthetic_)/i;

function isSyntheticProbeUser(user, options = {}) {
  const excludeExampleDomains = options.excludeExampleDomains !== false;
  if (!user || user.deleted_at || user.is_anonymous === true) {
    return true;
  }
  const uid = String(user?.id || '');
  if (uid.startsWith('00000000-0000-0000-0000-')) {
    return true;
  }
  const email = cleanLower(user?.email || '');
  // Tombstoned/anonymized PostDeploy & crest_cert probe accounts store a raw
  // base64 hash in auth.users.email with no "@" sign. Exclude them cleanly.
  if (email && !email.includes('@')) {
    return true;
  }
  if (
    email.endsWith('.invalid') ||
    email.endsWith('.local') ||
    email.endsWith('.test') ||
    email.endsWith('@hydra.bot') ||
    email.includes('@probe.') ||
    email.endsWith('@mail.tm') ||
    email.startsWith('signup_probe') ||
    email.startsWith('probe-') ||
    INTERNAL_SYNTHETIC_DOMAIN_RE.test(email) ||
    (EXAMPLE_RESERVED_DOMAIN_RE.test(email) && (excludeExampleDomains || SYNTHETIC_LOCAL_EXAMPLE_RE.test(email)))
  ) {
    return true;
  }
  const meta = extractUserMeta(user);
  if (meta.is_signup_probe === true || meta.synthetic_probe === true || meta.signup_probe === true) {
    return true;
  }
  const uname = cleanLower(meta.username || meta.poker_alias || meta.display_name || user?.username || '');
  if (uname && SYNTHETIC_UNAME_RE.test(uname)) {
    return true;
  }
  return false;
}

function isNonHumanProfile(profile, certAccountIds = null) {
  if (profile?.id && certAccountIds && certAccountIds.has(profile.id)) return true;
  if (!profile || typeof profile !== 'object') return false;
  if (profile.is_horse === true) return true;
  const uname = typeof profile.username === 'string' ? profile.username.trim() : '';
  return Boolean(uname && SYNTHETIC_UNAME_RE.test(uname));
}

async function fetchPublicProfileMap(sb, userIds, deadlineMs = Infinity) {
  const map = new Map();
  const certIds = new Set();
  let truncated = false;
  if (!sb || typeof sb.from !== 'function' || !Array.isArray(userIds) || userIds.length === 0) {
    return { map, certIds, truncated };
  }
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  const BATCH_SIZE = 100;
  try {
    for (let start = 0; start < uniqueIds.length; start += BATCH_SIZE) {
      if (Date.now() >= deadlineMs) {
        truncated = true;
        break;
      }
      let q = sb
        .from('profiles')
        .select('id, username, display_name, is_horse, phone_verified, email_verified, social_profile_completed, total_hands_played');
      if (typeof q?.in !== 'function') break;
      q = q.in('id', uniqueIds.slice(start, start + BATCH_SIZE));
      const res = await q;
      if (!res?.error && Array.isArray(res?.data)) {
        for (const row of res.data) {
          if (row?.id) map.set(row.id, row);
        }
      }
    }
  } catch {
    /* non-blocking: fall back to Auth metadata filtering only */
  }
  try {
    for (let start = 0; start < uniqueIds.length; start += BATCH_SIZE) {
      if (Date.now() >= deadlineMs) {
        truncated = true;
        break;
      }
      let cq = sb.from('ca_cert_accounts').select('user_id, active');
      if (typeof cq?.in !== 'function') break;
      cq = cq.in('user_id', uniqueIds.slice(start, start + BATCH_SIZE));
      const cRes = await cq;
      if (!cRes?.error && Array.isArray(cRes?.data)) {
        for (const row of cRes.data) {
          if (row?.user_id && row.active !== false) certIds.add(row.user_id);
        }
      }
    }
  } catch {
    /* non-blocking */
  }
  return { map, certIds, truncated };
}

function computePctDelta(current, previous) {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);
  if (prev <= 0) return cur > 0 ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

function buildDailySeries(users, nowMs, days = 7) {
  const buckets = [];
  const byKey = new Map();
  const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  // Derive today's exact YYYY-MM-DD in America/Chicago, then step calendar days
  // using UTC noon so spring/fall DST (23h/25h days) never duplicate or skip a date.
  const todayChicago = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const [y, m, d] = todayChicago.split('-').map((n) => parseInt(n, 10));
  const anchorUtcNoon = Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0);
  const dayMs = 24 * 60 * 60 * 1000;
  for (let i = days - 1; i >= 0; i -= 1) {
    const dt = new Date(anchorUtcNoon - i * dayMs);
    const key = dt.toISOString().slice(0, 10);
    const entry = { date: key, label: fmt.format(dt), count: 0 };
    buckets.push(entry);
    byKey.set(key, entry);
  }
  for (const user of users) {
    const ms = Date.parse(user?.created_at || '');
    if (!Number.isFinite(ms)) continue;
    const key = new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    const entry = byKey.get(key) || (buckets.length > 0 && key < buckets[0].date ? buckets[0] : null);
    if (entry) entry.count += 1;
  }
  return buckets;
}

/**
 * Bounded, read-only loader for recent 24h and 7d real-human signup counts,
 * attribution, and (for admin-only callers) the 15 latest real human signups.
 *
 * Uses Supabase Auth Admin `listUsers` (which excludes soft-deleted accounts
 * with `deleted_at IS NOT NULL`), filters synthetic/probe/cert/internal emails,
 * and cross-checks recent IDs against public `profiles` columns to exclude any
 * horses or synthetic usernames. Never emits raw emails or private PII.
 */
/** Which of these players ever paid for VIP by card. Null when it cannot be read: unknown is never shown as zero. */
async function loadVipIds(sb, ids, timeoutMs = 1500) {
  if (typeof sb?.from !== 'function' || !ids.length) return null;
  let timer = null;
  const read = async () => {
    const found = new Set();
    for (let at = 0; at < ids.length; at += 100) {
      const { data, error } = await sb.from('vip_subscriptions').select('user_id')
        // in-list: bounded to 100
        .in('user_id', ids.slice(at, at + 100)).not('stripe_subscription_id', 'is', null).not('stripe_subscription_id', 'like', 'diamond_%').limit(1000);
      if (error) return null;
      for (const row of data || []) found.add(row.user_id);
    }
    return found;
  };
  try {
    return await Promise.race([read(), new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); })]);
  } catch { return null; } finally { clearTimeout(timer); }
}

function buildProviderCompletionMatrix(rows = [], vipIds = null) {
  const buckets = {
    google: { provider: 'google', signups: 0, emailVerified: 0, phoneVerified: 0, profileCompleted: 0, clubJoined: 0, firstHandPlayed: 0, vipJoined: 0 },
    facebook: { provider: 'facebook', signups: 0, emailVerified: 0, phoneVerified: 0, profileCompleted: 0, clubJoined: 0, firstHandPlayed: 0, vipJoined: 0 },
    email: { provider: 'email', signups: 0, emailVerified: 0, phoneVerified: 0, profileCompleted: 0, clubJoined: 0, firstHandPlayed: 0, vipJoined: 0 },
  };
  for (const row of rows) {
    const rawProv = cleanLower(row?.authProvider || row?.provider || 'email');
    const key = rawProv === 'google' ? 'google' : rawProv === 'facebook' ? 'facebook' : 'email';
    const b = buckets[key];
    b.signups += 1;
    if (row?.emailVerified === true) b.emailVerified += 1;
    if (row?.phoneVerified === true) b.phoneVerified += 1;
    if (row?.profileCompleted === true) b.profileCompleted += 1;
    if (row?.clubJoined === true) b.clubJoined += 1;
    if (Number(row?.totalHandsPlayed || 0) > 0) b.firstHandPlayed += 1;
    if (vipIds?.has(row?.id)) b.vipJoined += 1;
  }
  const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);
  return Object.values(buckets).map((b) => ({
    ...b,
    emailVerifiedPct: pct(b.emailVerified, b.signups),
    phoneVerifiedPct: pct(b.phoneVerified, b.signups),
    profileCompletedPct: pct(b.profileCompleted, b.signups),
    clubJoinedPct: pct(b.clubJoined, b.signups),
    firstHandPct: pct(b.firstHandPlayed, b.signups),
    vipJoined: vipIds ? b.vipJoined : null,
    vipJoinedPct: vipIds ? pct(b.vipJoined, b.signups) : null,
  }));
}

export async function loadRealHumanSignupActivity(sb, options = {}) {
  const windowDays =
    Number.isInteger(options.windowDays) && options.windowDays > 0 ? options.windowDays : 7;
  const maxPages =
    Number.isInteger(options.maxPages) && options.maxPages > 0 ? options.maxPages : 10;
  const perPage =
    Number.isInteger(options.perPage) && options.perPage > 0 ? options.perPage : 1000;
  const timeoutMs =
    Number.isInteger(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 2500;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const recentLimit =
    Number.isInteger(options.recentLimit) && options.recentLimit > 0 ? options.recentLimit : 15;
  const excludeExampleDomains = options.excludeExampleDomains !== false;

  const empty = summarizeSignupAttribution([]);
  const emptyCounts = {
    new_users_15m: 0,
    new_users_1h: 0,
    new_users_24h: 0,
    new_users_7d: 0,
    last_signup_at: null,
    excludedSyntheticCount: 0,
    excluded24h: 0,
    excluded7d: 0,
  };
  const buildResult = (
    available,
    truncated,
    users7d,
    latestRealMs,
    recentSignups = [],
    excludedStats = { total: 0, h24: 0, d7: 0 },
    priorStats = { prior24h: 0, prior7d: 0 },
    providerCompletionMatrix = [],
  ) => {
    const cutoff24h = now - 24 * 60 * 60 * 1000;
    const cutoff1h = now - 60 * 60 * 1000;
    const cutoff15m = now - 15 * 60 * 1000;
    const users24h = [];
    let c1h = 0;
    let c15m = 0;
    for (const user of users7d) {
      const ms = Date.parse(user.created_at || '');
      if (!Number.isFinite(ms)) continue;
      if (ms >= cutoff24h) {
        users24h.push(user);
        if (ms >= cutoff1h) {
          c1h += 1;
          if (ms >= cutoff15m) c15m += 1;
        }
      }
    }
    const summary7d = summarizeSignupAttribution(users7d);
    const summary24h = summarizeSignupAttribution(users24h);
    const realCounts = available ? {
      new_users_15m: c15m,
      new_users_1h: c1h,
      new_users_24h: users24h.length,
      new_users_7d: users7d.length,
      last_signup_at: Number.isFinite(latestRealMs) ? new Date(latestRealMs).toISOString() : null,
      excludedSyntheticCount: excludedStats.total,
      excluded24h: excludedStats.h24,
      excluded7d: excludedStats.d7,
    } : emptyCounts;
    const dailySeries = available ? buildDailySeries(users7d, now, windowDays) : [];
    const deltas = available ? {
      last24h: users24h.length,
      prior24h: priorStats.prior24h,
      dayDeltaPct: computePctDelta(users24h.length, priorStats.prior24h),
      last7d: users7d.length,
      prior7d: priorStats.prior7d,
      weekDeltaPct: computePctDelta(users7d.length, priorStats.prior7d),
    } : null;
    const attribution = {
      available,
      truncated,
      window_days: windowDays,
      ...summary7d,
      last_24h: summary24h,
      last_7d: summary7d,
      realCounts: available ? realCounts : null,
      providerCompletionMatrix,
    };
    return {
      available,
      truncated,
      attribution,
      realCounts: available ? realCounts : null,
      dailySeries,
      deltas,
      recentSignups,
      providerCompletionMatrix,
    };
  };

  // Fast single-round-trip RPC path over smarter_private.sp_real_humans (~5ms vs ~1,400ms
  // multi-page auth.admin.listUsers scan), eliminating cold-start latency and JS/SQL drift.
  if (typeof sb?.rpc === 'function') {
    let rpcTimer = null;
    try {
      const rpcResp = await Promise.race([
        Promise.resolve(sb.rpc('fn_real_human_signup_activity', {
          p_window_days: windowDays,
          p_recent_limit: recentLimit,
          p_exclude_example_domains: excludeExampleDomains,
        })),
        new Promise((resolve) => {
          rpcTimer = setTimeout(() => resolve({ data: null, error: { message: 'rpc_timeout' } }), Math.min(timeoutMs, 3500));
        }),
      ]);
      if (rpcTimer) clearTimeout(rpcTimer);
      if (rpcResp && !rpcResp.error && rpcResp.data && typeof rpcResp.data === 'object' && rpcResp.data.counts) {
        const rpcCounts = rpcResp.data.counts;
        const rawUsers = Array.isArray(rpcResp.data.users) ? rpcResp.data.users : [];
        const normalizedUsers = rawUsers.map((row) => ({
          id: row.id || null,
          created_at: row.created_at || null,
          email_confirmed_at: row.email_confirmed_at || null,
          user_metadata: row.user_metadata && typeof row.user_metadata === 'object' ? row.user_metadata : {},
          app_metadata: row.app_metadata && typeof row.app_metadata === 'object'
            ? row.app_metadata
            : { provider: row.provider || 'email', ...(row.email_ownership ? { email_ownership: row.email_ownership } : {}) },
        }));
        const enrichedRows = rawUsers.map((row) => {
          const isUnproven = row.email_ownership === 'unproven';
          const emailVerified = Boolean((row.email_confirmed_at && !isUnproven) || row.email_verified === true);
          const emailStatus = emailVerified
            ? 'verified'
            : (row.email_confirmed_at && isUnproven ? 'unproven' : 'unconfirmed');
          return {
            id: row.id || null,
            username: row.username || null,
            displayName: row.display_name || null,
            authProvider: resolveAuthProvider({
              app_metadata: row.app_metadata || { provider: row.provider || 'email' },
            }),
            emailVerified,
            emailStatus,
            phoneVerified: row.phone_verified === true,
            profileCompleted: row.social_profile_completed === true,
            clubJoined: row.club_joined === true,
            totalHandsPlayed: Number(row.total_hands_played || 0),
            createdAt: row.created_at || null,
          };
        });
        const recentSignups = options.includeRecent ? enrichedRows.slice(0, recentLimit) : [];
        const providerCompletionMatrix = buildProviderCompletionMatrix(enrichedRows, await loadVipIds(sb, enrichedRows.map((row) => row.id).filter(Boolean)));
        const latestMs = rpcCounts.last_signup_at ? Date.parse(rpcCounts.last_signup_at) : NaN;
        const result = buildResult(
          true,
          false,
          normalizedUsers,
          latestMs,
          recentSignups,
          {
            total: Number(rpcCounts.excluded_total || 0),
            h24: Number(rpcCounts.excluded_24h || 0),
            d7: Number(rpcCounts.excluded_7d || 0),
          },
          {
            prior24h: Number(rpcCounts.prior_24h || 0),
            prior7d: Number(rpcCounts.prior_7d || 0),
          },
          providerCompletionMatrix,
        );
        // Pin exact Postgres window counts from counts CTE so server clock and RPC match identically.
        if (result.realCounts) {
          result.realCounts.new_users_15m = Number(rpcCounts.new_users_15m ?? result.realCounts.new_users_15m);
          result.realCounts.new_users_1h = Number(rpcCounts.new_users_1h ?? result.realCounts.new_users_1h);
          result.realCounts.new_users_24h = Number(rpcCounts.new_users_24h ?? result.realCounts.new_users_24h);
          result.realCounts.new_users_7d = Number(rpcCounts.new_users_7d ?? result.realCounts.new_users_7d);
          if (result.attribution?.realCounts) {
            result.attribution.realCounts = { ...result.realCounts };
          }
        }
        return result;
      }
    } catch {
      /* fall through to bounded listUsers fallback */
    } finally {
      if (rpcTimer) clearTimeout(rpcTimer);
    }
  }

  if (!sb?.auth?.admin?.listUsers) {
    return buildResult(false, false, [], NaN, []);
  }

  const cutoff7d = now - windowDays * 24 * 60 * 60 * 1000;
  const cutoff14d = now - windowDays * 2 * 24 * 60 * 60 * 1000;
  const cutoff24h = now - 24 * 60 * 60 * 1000;
  const cutoff48h = now - 48 * 60 * 60 * 1000;
  const startedAt = Date.now();

  try {
    const candidates7d = [];
    const candidatesPrior7d = [];
    const allCleanCandidates = [];
    let latestRealMs = NaN;
    let excludedSyntheticCount = 0;
    let excluded24h = 0;
    let excluded7d = 0;
    let truncated = false;
    let pagesFetched = 0;

    for (let page = 1; page <= maxPages; page += 1) {
      const remainingMs = timeoutMs - (Date.now() - startedAt);
      if (remainingMs <= 0) {
        truncated = true;
        break;
      }
      let pageTimer = null;
      const pageResult = await Promise.race([
        Promise.resolve().then(() => sb.auth.admin.listUsers({ page, perPage })),
        new Promise((resolve) => {
          pageTimer = setTimeout(() => resolve({ timedOut: true }), remainingMs);
        }),
      ]).finally(() => {
        if (pageTimer !== null) clearTimeout(pageTimer);
      });
      if (pageResult?.timedOut) {
        if (pagesFetched === 0) return buildResult(false, true, [], NaN, []);
        truncated = true;
        break;
      }
      const { data, error } = pageResult || {};
      if (error) {
        if (pagesFetched === 0) return buildResult(false, false, [], NaN, []);
        truncated = true;
        break;
      }
      pagesFetched += 1;
      const pageUsers = Array.isArray(data?.users) ? data.users : [];
      for (const user of pageUsers) {
        if (!user) continue;
        const createdMs = Date.parse(user.created_at || '');
        if (isSyntheticProbeUser(user, { excludeExampleDomains })) {
          excludedSyntheticCount += 1;
          if (Number.isFinite(createdMs) && createdMs >= cutoff7d) excluded7d += 1;
          if (Number.isFinite(createdMs) && createdMs >= cutoff24h) excluded24h += 1;
          continue;
        }
        if (!Number.isFinite(createdMs) || createdMs > now + 60_000) continue;
        if (!Number.isFinite(latestRealMs) || createdMs > latestRealMs) {
          latestRealMs = createdMs;
        }
        if (createdMs >= cutoff7d) {
          candidates7d.push(user);
        } else if (createdMs >= cutoff14d) {
          candidatesPrior7d.push(user);
        }
        if (options.includeRecent) {
          allCleanCandidates.push({ user, createdMs });
        }
      }
      if (pageUsers.length < perPage) {
        break;
      }
      const firstMs = Date.parse(pageUsers[0]?.created_at || '');
      const lastMs = Date.parse(pageUsers[pageUsers.length - 1]?.created_at || '');
      if (Number.isFinite(firstMs) && Number.isFinite(lastMs) && firstMs >= lastMs && lastMs < cutoff14d) {
        break;
      }
      if (page === maxPages) {
        truncated = true;
      }
    }

    // Cross-check recent 14d users (+ top recent fallback) against public profiles
    // & ca_cert_accounts to exclude horses, cert accounts, and synthetic usernames.
    const recentPool = options.includeRecent
      ? allCleanCandidates.sort((a, b) => b.createdMs - a.createdMs).slice(0, Math.max(recentLimit * 3, 45)).map((x) => x.user)
      : [];
    const lookupIds = [
      ...new Set([
        ...candidates7d.map((u) => u.id),
        ...candidatesPrior7d.map((u) => u.id),
        ...recentPool.map((u) => u.id),
      ].filter(Boolean)),
    ];
    const { map: profileMap, certIds, truncated: profileMapTruncated } = await fetchPublicProfileMap(
      sb,
      lookupIds,
      startedAt + timeoutMs,
    );
    if (profileMapTruncated) truncated = true;

    const verified7d = [];
    for (const u of candidates7d) {
      const p = profileMap.get(u.id);
      if (certIds.has(u.id) || isNonHumanProfile(p, certIds)) {
        excludedSyntheticCount += 1;
        excluded7d += 1;
        const ms = Date.parse(u.created_at || '');
        if (Number.isFinite(ms) && ms >= cutoff24h) excluded24h += 1;
      } else {
        verified7d.push(u);
      }
    }
    const verifiedPrior7d = candidatesPrior7d.filter((u) => !certIds.has(u.id) && !isNonHumanProfile(profileMap.get(u.id), certIds));
    const prior24h = verified7d.filter((u) => {
      const ms = Date.parse(u.created_at || '');
      return Number.isFinite(ms) && ms >= cutoff48h && ms < cutoff24h;
    }).length;

    // Never fall back to pre-filtered latestRealMs (which could belong to an
    // excluded horse/cert user). Derive from verified real human signups only.
    const verifiedPoolForLatest = verified7d.length > 0 ? verified7d : verifiedPrior7d;
    let verifiedLatestMs = NaN;
    if (verifiedPoolForLatest.length > 0) {
      verifiedLatestMs = verifiedPoolForLatest.reduce((max, u) => {
        const ms = Date.parse(u.created_at || '');
        return Number.isFinite(ms) && (!Number.isFinite(max) || ms > max) ? ms : max;
      }, NaN);
    } else if (candidates7d.length === 0 && candidatesPrior7d.length === 0) {
      verifiedLatestMs = latestRealMs;
    }

    const recentSignups = options.includeRecent
      ? recentPool
        .filter((u) => !certIds.has(u.id) && !isNonHumanProfile(profileMap.get(u.id), certIds))
        .slice(0, recentLimit)
        .map((u) => {
          const p = profileMap.get(u.id) || {};
          const meta = extractUserMeta(u);
          const appMeta = extractAppMeta(u);
          const isUnproven = appMeta.email_ownership === 'unproven';
          const emailVerified = Boolean((u.email_confirmed_at && !isUnproven) || p.email_verified === true);
          const emailStatus = emailVerified
            ? 'verified'
            : (u.email_confirmed_at && isUnproven ? 'unproven' : 'unconfirmed');
          return {
            id: u.id || null,
            username: p.username || meta.username || null,
            displayName: p.display_name || null,
            authProvider: resolveAuthProvider(u),
            emailVerified,
            emailStatus,
            phoneVerified: p.phone_verified === true,
            profileCompleted: p.social_profile_completed === true,
            totalHandsPlayed: Number(p.total_hands_played || 0),
            createdAt: u.created_at || null,
          };
        })
      : [];

    const matrixRows = verified7d.map((u) => {
      const p = profileMap.get(u.id) || {};
      const appMeta = extractAppMeta(u);
      const isUnproven = appMeta.email_ownership === 'unproven';
      const emailVerified = Boolean((u.email_confirmed_at && !isUnproven) || p.email_verified === true);
      return {
        authProvider: resolveAuthProvider(u),
        emailVerified,
        phoneVerified: p.phone_verified === true,
        profileCompleted: p.social_profile_completed === true,
        clubJoined: false,
        totalHandsPlayed: Number(p.total_hands_played || 0),
      };
    });
    const providerCompletionMatrix = buildProviderCompletionMatrix(matrixRows);

    return buildResult(
      true,
      truncated,
      verified7d,
      verifiedLatestMs,
      recentSignups,
      { total: excludedSyntheticCount, h24: excluded24h, d7: excluded7d },
      { prior24h, prior7d: verifiedPrior7d.length },
      providerCompletionMatrix,
    );
  } catch {
    return buildResult(false, false, [], NaN, []);
  }
}

/**
 * Bounded, read-only loader for recent 24h and 7d signup attribution via
 * Supabase Auth Admin API. Wrapped in strict timeout + try/catch so it can
 * never slow down or break /api/health/signup or /admin/signup-health.
 */
export async function loadRecentSignupAttribution(sb, options = {}) {
  const result = await loadRealHumanSignupActivity(sb, {
    ...options,
    includeRecent: false,
    excludeExampleDomains: options.excludeExampleDomains === true,
  });
  return result.attribution;
}
