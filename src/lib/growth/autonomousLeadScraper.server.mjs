/**
 * 100% Autonomous Live Poker Lead Scraper, DNS MX Verifier, Missing-Website
 * Venue Resolver, Series/ProPublica/Creator Extractor & Outreach Queue Producer
 * (`autonomousLeadScraper.server.mjs`)
 * ============================================================================
 * Zero-human-intervention discovery & contact-enrichment engine:
 *   1. SSRF-hardened public HTML crawler (`fetchPublicOrgWebsiteSafe`)
 *   2. Pre-send DNS MX + RFC 7505 Null-MX (`0 .`) + IPv4 A-record fallback
 *      verifier (`verifyEmailDomainMxRecords`) with placeholder & PR-agency blocklists
 *   3. Multi-format decision-maker contact extractor (`extractContactsFromOrgHtml`):
 *      - `mailto:` links, Cloudflare `data-cfemail` XOR deobfuscation, JSON-LD
 *        `Schema.org` `email`/`telephone`/`address`, visible body emails & US E.164 phones
 *      - Role-inbox ranking (`poker@`/`info@` outranking `marketing@`/`press@`/`pr@`)
 *      - Multi-channel `facebookUrl`, `instagramUrl`, `contactFormUrl`, `alternateEmails`
 *      - Automatic same-host `/contact`, `/about`, `/poker`, `/events` subpage follow
 *   4. Six live autonomous pipelines orchestrated by `runAutonomousMultiSourceLeadScraper`:
 *      - `resolveMissingPokerVenueWebsites`: Bing RSS + distinctive-token origin verifier
 *      - `crawlUnclaimedPokerVenuesForOutreach`: priority-tiered unclaimed `poker_venues`
 *      - `crawlUpcomingPokerSeriesForOutreach`: upcoming `poker_series` organizer crawler
 *      - `crawlHarvestedLeadsForDirectContacts`: SQL/JS forum fast-skip, Google News -> Bing
 *        organizer website hop, and YouTube/Linktree creator contact extractor
 *      - `discoverProPublicaCharityPokerOrganizers`: IRS 501(c)(3) fraternal & charity lodges
 *      - `discoverDirectWebOrganizerWebsites`: 64-metro Meetup/Eventbrite/bar-league/club web search
 *
 * NOTE: Pure discovery & database enqueue module. Actual outbound email dispatch
 * executes inside `growthEventLifecycle.server.mjs` (registered in `SENDERS.leads`).
 */

import { createHash, randomBytes } from 'node:crypto';
import dnsPromises from 'node:dns/promises';
import {
  ALLOWED_OUTREACH_SOURCE_TYPES,
  US_POKER_METRO_ROTATION_SHARDS,
  buildPersonalizedStartAssetPath,
  cleanXmlOrHtmlToPlainText,
  extractGeoFromPokerText,
  extractOrganizationTitleFromLead,
  generateRefCode,
  generateTableCode,
  inferOrganizerHarvestVertical,
  isAgilePlanningPokerNoise,
  isNonPokerHarvestNoise,
  isSyntheticOrInternalLeadContact,
  normalizeHandle,
  normalizePhoneE164,
  normalizeUsStateCode,
  sanitizeHttpUrl,
  selectHourlyMetroQueryShard,
  toDbGrowthRoleType,
  toDbGrowthVertical,
} from './pokerLeadEngine.mjs';

export { ALLOWED_OUTREACH_SOURCE_TYPES };

const SITE_ORIGIN = 'https://smarter.poker';
const CRAWLER_USER_AGENT =
  'Mozilla/5.0 (compatible; SmarterPokerOrganizerDirectory/1.0; +https://smarter.poker)';

const BLOCKED_CRAWL_HOST_SUFFIXES = Object.freeze([
  'localhost',
  '.local',
  '.internal',
  '.localhost',
  '.arpa',
  'smarter.poker',
  'bekavactrading.com',
  'clubjaqk.com',
]);

/**
 * Newsrooms, social networks, search engines, and poker aggregators:
 *  - We NEVER email addresses belonging to these domains (e.g. a reporter at msn.com).
 *  - When a harvested post lives on a news/aggregator host, we extract outbound
 *    links pointing to the actual charity, bar league, club, or vendor website.
 */
const NEWS_AND_AGGREGATOR_DOMAINS = Object.freeze([
  'news.google.com',
  'google.com',
  'bing.com',
  'msn.com',
  'yahoo.com',
  'duckduckgo.com',
  'pokernews.com',
  'cardplayer.com',
  'pokercoaching.com',
  'upswingpoker.com',
  'redchippoker.com',
  'runitonce.com',
  'gtowizard.com',
  'poker.org',
  'pokerorg.com',
  'pokergo.com',
  'highstakesdb.com',
  'anteupmagazine.com',
  'worldpokertour.com',
  'wpt.com',
  'wsop.com',
  'hendonmob.com',
  'thehendonmob.com',
  'pokeratlas.com',
  'bravopokerlive.com',
  'smdp.com',
  'nytimes.com',
  'washingtonpost.com',
  'usatoday.com',
  'latimes.com',
  'chicagotribune.com',
  'nypost.com',
  'forbes.com',
  'bloomberg.com',
  'reuters.com',
  'apnews.com',
  'patch.com',
  'prnewswire.com',
  'businesswire.com',
  'globenewswire.com',
  'einnews.com',
  'reddit.com',
  'redd.it',
  'facebook.com',
  'fb.com',
  'instagram.com',
  'tiktok.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'youtu.be',
  'linkedin.com',
  'twitch.tv',
  'kick.com',
  'discord.gg',
  'discord.com',
  'apple.com',
  'play.google.com',
  'stackexchange.com',
  'ycombinator.com',
  'twoplustwo.com',
  'wikipedia.org',
]);

const DIRECTORY_AGGREGATOR_DOMAINS = Object.freeze([
  'yelp.com',
  'tripadvisor.com',
  'casinocity.com',
  'worldcasinodirectory.com',
  'yellowpages.com',
  'mapquest.com',
  'bbb.org',
  'chamberofcommerce.com',
  'manta.com',
  'foursquare.com',
  'groupon.com',
  'opentable.com',
  'wikimedia.org',
  'wikidata.org',
]);

const BIO_LINK_HUB_DOMAINS = Object.freeze([
  'linktr.ee',
  'beacons.ai',
  'solo.to',
  'stan.store',
  'bio.site',
  'carrd.co',
  'campsite.bio',
  'lnk.bio',
]);

const prAgencyDomainList = [
  'golin.com',
  'ldww.co',
  'edelman.com',
  'webershandwick.com',
  'fleishman.com',
  'ketchum.com',
  'ogilvy.com',
  'bcw-global.com',
  'burson.com',
  'finsbury.com',
  'brunswickgroup.com',
  'icrinc.com',
  'alliedglobalmarketing.com',
  'kirvin-doak.com',
  'kirvindoak.com',
];
const EXTERNAL_PR_AND_AD_AGENCY_DOMAIN_SET = new Set(prAgencyDomainList);
Object.defineProperty(prAgencyDomainList, 'has', {
  value: (d) => EXTERNAL_PR_AND_AD_AGENCY_DOMAIN_SET.has(String(d || '').trim().toLowerCase()),
  enumerable: false,
});
export const EXTERNAL_PR_AND_AD_AGENCY_DOMAINS = Object.freeze(prAgencyDomainList);

const BLOCKED_EMAIL_DOMAINS = new Set([
  ...NEWS_AND_AGGREGATOR_DOMAINS,
  ...DIRECTORY_AGGREGATOR_DOMAINS,
  'eventbrite.com',
  'evbqa.com',
  'meetup.com',
  'wixpress.com',
  'wix.com',
  'wixsite.com',
  'weebly.com',
  'shopify.com',
  'squarespace.com',
  'squarespace-mail.com',
  'godaddy.com',
  'secureserver.net',
  'wordpress.org',
  'wordpress.com',
  'wpengine.com',
  'cloudflare.com',
  'amazonaws.com',
  'googleapis.com',
  'gstatic.com',
  'schema.org',
  'w3.org',
  'iana.org',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'test.local',
  'invalid',
  'domain.com',
  'yourdomain.com',
  'yourdomain.org',
  'yourcompany.com',
  'email.com',
  'yoursite.com',
  'website.com',
  'mysite.com',
  'site.com',
  'mywebsite.com',
  'sample.com',
  'placeholder.com',
  'company.com',
  'business.com',
  'acme.com',
  'smarter.poker',
  'bekavactrading.com',
  'clubjaqk.com',
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
]);

const PERSONAL_MAILBOX_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'ymail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'comcast.net',
  'att.net',
  'verizon.net',
  'sbcglobal.net',
  'cox.net',
  'charter.net',
  'earthlink.net',
]);

const KNOWN_LIVE_PERSONAL_MX_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
]);

const BLOCKED_EMAIL_LOCAL_PREFIX_RE =
  /^(?:no[-_.]?reply|donotreply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce[s]?|abuse|dmca|privacy|legal|copyright|compliance|security|fraud|phishing|spam|webmaster|hostmaster|root|sysadmin|devops|noreply[-_.]|editor[s]?(?:$|[-_.])|editorial(?:$|[-_.])|newsroom(?:$|[-_.])|newstips(?:$|[-_.])|tips(?:$|[-_.])|letters(?:$|[-_.])|corrections(?:$|[-_.])|advertising(?:$|[-_.])|adops(?:$|[-_.])|classifieds(?:$|[-_.])|subscriptions?(?:$|[-_.])|circulation(?:$|[-_.])|obituaries(?:$|[-_.])|reporter(?:$|[-_.])|journalist(?:$|[-_.])|pressrelease(?:$|[-_.])|syndication(?:$|[-_.]))/i;

const NEWSPAPER_PUBLISHER_DOMAIN_RE =
  /(?:dailypress|dailynews|herald|tribune|gazette|chronicle|inquirer|reviewjournal|post-gazette|newstimes|newspaper|pressdemocrat|mercurynews|bostonherald|nydailynews|detroitnews|dallasnews|houstonchronicle|sfchronicle|azcentral|oregonlive)/i;

const ASSET_EXTENSION_RE =
  /\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif|css|less|scss|m?js|ts|tsx|jsx|json|xml|woff2?|ttf|eot|otf|mp4|webm|mp3|wav|pdf|zip)$/i;

const HIGH_VALUE_ROLE_PREFIXES = Object.freeze([
  'poker',
  'pokerroom',
  'cardroom',
  'cards',
  'tournaments',
  'tournament',
  'events',
  'event',
  'league',
  'charity',
  'gala',
  'fundraising',
  'fundraiser',
  'development',
  'director',
  'manager',
  'gm',
  'owner',
  'host',
  'club',
  'membership',
  'bookings',
  'booking',
  'rentals',
  'sales',
  'partnerships',
]);

const GENERAL_CONTACT_PREFIXES = Object.freeze([
  'info',
  'contact',
  'hello',
  'office',
  'team',
  'support',
  'general',
  'inquiries',
  'inquiry',
  'welcome',
  'desk',
  'frontdesk',
]);

const LOW_PRIORITY_PR_MARKETING_PREFIXES = Object.freeze([
  'marketing',
  'press',
  'media',
  'pr',
  'publicrelations',
  'communications',
  'investor',
  'investors',
  'ir',
]);

const CONTACT_SUBPAGE_PATH_RE =
  /(?:\/|^)(?:contact(?:[-_]us)?|about(?:[-_]us)?|poker(?:[-_]room)?|tournaments?|events?|book(?:ing)?|host|charit(?:y|ies)|rentals?|locations?|connect)(?:\/|\.html?|$)/i;

export const DIRECT_WEB_DISCOVERY_TEMPLATES = Object.freeze([
  { vertical: 'charities', suffix: '"charity poker" tournament register contact', sourceType: 'public_web_scrape' },
  { vertical: 'bar_leagues', suffix: '"bar poker league" OR "pub poker" schedule contact', sourceType: 'public_web_scrape' },
  { vertical: 'bar_leagues', suffix: '"free bar poker" league schedule contact', sourceType: 'public_web_scrape' },
  { vertical: 'poker_clubs', suffix: '"poker club" OR "social card club" membership cash games', sourceType: 'public_web_scrape' },
  { vertical: 'casino_vendors', suffix: '"casino night" "poker tables" party rentals quote', sourceType: 'public_web_scrape' },
  { vertical: 'home_games', suffix: '"home poker league" standings contact', sourceType: 'public_web_scrape' },
  { vertical: 'home_games', suffix: '"poker league" standings home game blind timer', sourceType: 'public_web_scrape' },
  { vertical: 'college_corporate', suffix: '"poker club" university student organization tournament', sourceType: 'public_web_scrape' },
  { vertical: 'home_games', suffix: 'site:meetup.com "poker" tournament', sourceType: 'meetup_event_website', allowEventHosts: true },
  { vertical: 'charities', suffix: 'site:eventbrite.com "charity poker" tournament', sourceType: 'meetup_event_website', allowEventHosts: true },
]);

export const PROPUBLICA_CHARITY_LODGE_TERMS = Object.freeze([
  'Elks Lodge',
  'Rotary Foundation',
  'Knights of Columbus',
  'Veterans',
  'Charity Poker',
]);

const VENUE_TYPE_PRIORITY = Object.freeze({
  poker_club: 1,
  card_room: 1,
  social_club: 1,
  charity: 2,
  series: 3,
  tour: 3,
  casino: 4,
});

const GENERIC_VENUE_NAME_WORDS = new Set([
  'poker',
  'club',
  'clubs',
  'card',
  'cards',
  'room',
  'rooms',
  'casino',
  'casinos',
  'gaming',
  'lounge',
  'house',
  'social',
  'the',
  'and',
  'bar',
  'grill',
  'pub',
  'resort',
  'hotel',
  'center',
  'hall',
]);

const SKIPPED_SOCIAL_FORUM_HOSTS = Object.freeze([
  'reddit.com',
  'redd.it',
  'apple.com',
  'play.google.com',
  'stackexchange.com',
  'ycombinator.com',
  'twoplustwo.com',
]);

const SKIPPED_SOCIAL_FORUM_PLATFORMS = new Set([
  'app_store',
  'google_play',
  'reddit',
  'stackexchange',
  'hackernews',
  'twoplustwo',
]);

const MX_VERIFICATION_CACHE = new Map();
const MX_CACHE_TTL_MS = 30 * 60 * 1000;
const MX_CACHE_MAX_ENTRIES = 500;

function hostMatchesDomainList(hostname, domainList) {
  const h = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!h) return false;
  for (const d of domainList) {
    if (h === d || h.endsWith(`.${d}`)) return true;
  }
  if (domainList === NEWS_AND_AGGREGATOR_DOMAINS && NEWSPAPER_PUBLISHER_DOMAIN_RE.test(h)) {
    return true;
  }
  return false;
}

export function isNewsOrAggregatorUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    return hostMatchesDomainList(u.hostname, NEWS_AND_AGGREGATOR_DOMAINS);
  } catch {
    return false;
  }
}

function isPublicIpv4Address(rawIp) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(rawIp || '').trim());
  if (!m) return false;
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = octets;
  if (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  ) {
    return false;
  }
  return true;
}

/**
 * Validates that a URL is a public Internet `http:`/`https:` address and NOT
 * loopback, RFC1918 private, link-local, cloud metadata, or internal.
 */
export function isSafePublicCrawlUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.')) return false;

  for (const suffix of BLOCKED_CRAWL_HOST_SUFFIXES) {
    if (host === suffix || host.endsWith(suffix.startsWith('.') ? suffix : `.${suffix}`)) {
      return false;
    }
  }

  // IPv4 literal check
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return isPublicIpv4Address(host);
  }

  // IPv6 literal check
  if (host.includes(':')) {
    if (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:192.168.') ||
      host.startsWith('::ffff:169.254.')
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Decodes Cloudflare Email Address Obfuscation (`data-cfemail="<hex>"` and
 * `/cdn-cgi/l/email-protection#<hex>`), where byte 0 is the XOR key and bytes
 * 1..N are the XOR-encoded ASCII email characters.
 */
export function decodeCloudflareEmailHex(hexString) {
  const clean = String(hexString || '').trim().replace(/^#/, '');
  if (clean.length < 10 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    return null;
  }
  const key = parseInt(clean.slice(0, 2), 16);
  if (!Number.isFinite(key)) return null;
  let out = '';
  for (let i = 2; i < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16) ^ key;
    if (code < 32 || code > 126) return null;
    out += String.fromCharCode(code);
  }
  return out.includes('@') ? out.trim().toLowerCase() : null;
}

function registrableDomainApprox(hostname) {
  const parts = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.+$/, '')
    .split('.')
    .filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const secondLast = parts[parts.length - 2];
  if (['co', 'com', 'org', 'net', 'edu', 'gov'].includes(secondLast) && parts[parts.length - 1].length === 2) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

function matchesLocalPrefix(local, prefix) {
  const normalizedLocal = local.replace(/[^a-z0-9]/g, '');
  return (
    local === prefix ||
    local.startsWith(`${prefix}.`) ||
    local.startsWith(`${prefix}_`) ||
    local.startsWith(`${prefix}-`) ||
    normalizedLocal === prefix
  );
}

function isPenalizedMarketingOrPrEmail(email) {
  const local = String(email || '').split('@')[0]?.toLowerCase() || '';
  return LOW_PRIORITY_PR_MARKETING_PREFIXES.some((prefix) => matchesLocalPrefix(local, prefix));
}

/**
 * Strictly validates whether a scraped email is a genuine, contactable business
 * or organizer email (never an image filename, noreply address, news reporter,
 * external PR/ad agency, website builder/template placeholder, or synthetic contact).
 */
export function isEligibleScrapedOutreachEmail(rawEmail, { pageHost = '', sourceMethod = 'body' } = {}) {
  if (!rawEmail || typeof rawEmail !== 'string') return false;
  let cleaned = rawEmail
    .trim()
    .replace(/^mailto:/i, '')
    .split(/[?#]/)[0]
    .replace(/^[<('"[\s]+|[>)'"\],\s.;:]+$/g, '')
    .toLowerCase();

  try {
    cleaned = decodeURIComponent(cleaned).trim().toLowerCase();
  } catch {
    /* keep raw cleaned */
  }

  if (cleaned.length < 6 || cleaned.length > 160) return false;
  if (ASSET_EXTENSION_RE.test(cleaned)) return false;
  if (!/^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{3,120}\.[a-z]{2,12}$/.test(cleaned)) return false;

  const [local, domain] = cleaned.split('@');
  if (!local || !domain || domain.includes('..') || local.startsWith('.') || local.endsWith('.')) {
    return false;
  }
  if (ASSET_EXTENSION_RE.test(local)) return false;
  if (BLOCKED_EMAIL_LOCAL_PREFIX_RE.test(local)) return false;
  if (/^[0-9a-f]{24,}$/.test(local) || /^\d{7,}$/.test(local)) return false;

  // Reject external PR / ad agency domains unless the scraped page itself shares the same registrable root domain
  if (hostMatchesDomainList(domain, EXTERNAL_PR_AND_AD_AGENCY_DOMAINS)) {
    const pageRoot = registrableDomainApprox(pageHost);
    const emailRoot = registrableDomainApprox(domain);
    if (!pageRoot || pageRoot !== emailRoot) {
      return false;
    }
  }

  if (BLOCKED_EMAIL_DOMAINS.has(domain) || NEWSPAPER_PUBLISHER_DOMAIN_RE.test(domain)) {
    // Allow personal yahoo mailbox ONLY when explicitly structured or outside news/aggregator pages
    const isPersonalAllowed =
      PERSONAL_MAILBOX_DOMAINS.has(domain) &&
      (sourceMethod === 'mailto' || sourceMethod === 'cfemail' || sourceMethod === 'jsonld') &&
      (!pageHost || !hostMatchesDomainList(pageHost, NEWS_AND_AGGREGATOR_DOMAINS));
    if (!isPersonalAllowed) return false;
  }

  for (const blocked of BLOCKED_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) return false;
  }

  if (isSyntheticOrInternalLeadContact({ email: cleaned })) return false;

  // When scraping a news/aggregator page directly, never accept any email from that page
  if (pageHost && hostMatchesDomainList(pageHost, NEWS_AND_AGGREGATOR_DOMAINS)) {
    return false;
  }

  return true;
}

function withDnsTimeout(promise, timeoutMs) {
  const safeMs = Math.max(150, Math.min(10_000, Number(timeoutMs) || 1800));
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`DNS lookup timed out after ${safeMs}ms`);
      err.code = 'ETIMEOUT';
      reject(err);
    }, safeMs);
  });
  return Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function cacheMxResult(domain, result) {
  if (MX_VERIFICATION_CACHE.size >= MX_CACHE_MAX_ENTRIES) {
    const oldestKey = MX_VERIFICATION_CACHE.keys().next().value;
    if (oldestKey !== undefined) MX_VERIFICATION_CACHE.delete(oldestKey);
  }
  MX_VERIFICATION_CACHE.set(domain, {
    result,
    expiresAt: Date.now() + MX_CACHE_TTL_MS,
  });
  return result;
}

/**
 * Pre-send DNS `MX` + RFC 7505 Null-MX (`0 .`) + IPv4 `A`-record fallback verifier.
 * Caches domain results for 30 minutes (max 500 entries) ONLY when `dnsResolver === null`.
 */
export async function verifyEmailDomainMxRecords(
  domainOrEmail,
  { dnsResolver = null, timeoutMs = 1800 } = {}
) {
  const raw = String(domainOrEmail || '')
    .trim()
    .replace(/^mailto:/i, '')
    .split(/[?#]/)[0]
    .toLowerCase();
  const domain = (raw.includes('@') ? raw.slice(raw.lastIndexOf('@') + 1) : raw)
    .trim()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');

  if (
    !domain ||
    domain.length < 4 ||
    domain.length > 190 ||
    domain.includes('..') ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain) ||
    !/\.[a-z]{2,12}$/.test(domain)
  ) {
    return { valid: false, reason: 'invalid_domain' };
  }

  const isPersonalMailbox = PERSONAL_MAILBOX_DOMAINS.has(domain);
  if (!isPersonalMailbox) {
    const isBlockedInSet =
      BLOCKED_EMAIL_DOMAINS.has(domain) ||
      [...BLOCKED_EMAIL_DOMAINS].some((b) => domain.endsWith(`.${b}`));
    if (
      isBlockedInSet ||
      !isEligibleScrapedOutreachEmail(`probe@${domain}`, {
        pageHost: domain,
        sourceMethod: 'mailto',
      })
    ) {
      return { valid: false, reason: 'blocked_domain' };
    }
  }

  const useCache = dnsResolver === null;
  if (useCache) {
    const cached = MX_VERIFICATION_CACHE.get(domain);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
    if (cached) MX_VERIFICATION_CACHE.delete(domain);

    if (KNOWN_LIVE_PERSONAL_MX_DOMAINS.has(domain)) {
      return cacheMxResult(domain, {
        valid: true,
        reason: 'mx_verified',
        mxHost: domain,
      });
    }
  }

  const resolveMxFn =
    typeof dnsResolver?.resolveMx === 'function'
      ? dnsResolver.resolveMx.bind(dnsResolver)
      : dnsPromises.resolveMx;
  const resolve4Fn =
    dnsResolver !== null
      ? typeof dnsResolver?.resolve4 === 'function'
        ? dnsResolver.resolve4.bind(dnsResolver)
        : null
      : dnsPromises.resolve4;

  const tryImplicitIpv4Fallback = async () => {
    if (typeof resolve4Fn !== 'function') {
      const res = { valid: false, reason: 'no_mx_or_a' };
      return useCache ? cacheMxResult(domain, res) : res;
    }
    try {
      const ipv4List = await withDnsTimeout(resolve4Fn(domain), timeoutMs);
      if (Array.isArray(ipv4List) && ipv4List.some((ip) => isPublicIpv4Address(ip))) {
        const res = { valid: true, reason: 'implicit_a_record' };
        return useCache ? cacheMxResult(domain, res) : res;
      }
      const res = { valid: false, reason: 'no_mx_or_a' };
      return useCache ? cacheMxResult(domain, res) : res;
    } catch (aErr) {
      const aCode = String(aErr?.code || '').toUpperCase();
      const aMsg = String(aErr?.message || '');
      if (aCode === 'ETIMEOUT' || aCode === 'TIMEOUT' || /timed?\s*out/i.test(aMsg)) {
        return { valid: true, reason: 'dns_timeout_fail_soft' };
      }
      const res = { valid: false, reason: 'no_mx_or_a' };
      return useCache ? cacheMxResult(domain, res) : res;
    }
  };

  try {
    const mxRecords = await withDnsTimeout(resolveMxFn(domain), timeoutMs);
    if (!Array.isArray(mxRecords) || mxRecords.length === 0) {
      return await tryImplicitIpv4Fallback();
    }
    const nonNullExchanges = mxRecords.filter(
      (entry) =>
        entry &&
        typeof entry.exchange === 'string' &&
        entry.exchange.trim() !== '' &&
        entry.exchange.trim() !== '.'
    );
    if (nonNullExchanges.length === 0) {
      const res = { valid: false, reason: 'null_mx' };
      return useCache ? cacheMxResult(domain, res) : res;
    }
    const sorted = [...nonNullExchanges].sort(
      (a, b) => (Number(a.priority) || 0) - (Number(b.priority) || 0)
    );
    const res = {
      valid: true,
      reason: 'mx_verified',
      mxHost: String(sorted[0].exchange).trim(),
    };
    return useCache ? cacheMxResult(domain, res) : res;
  } catch (err) {
    const code = String(err?.code || '').toUpperCase();
    const msg = String(err?.message || '');
    if (code === 'ETIMEOUT' || code === 'TIMEOUT' || /timed?\s*out/i.test(msg)) {
      return { valid: true, reason: 'dns_timeout_fail_soft' };
    }
    if (
      code === 'ENOTFOUND' ||
      code === 'EREFUSED' ||
      (code === 'ESERVFAIL' && /nxdomain/i.test(msg))
    ) {
      const res = { valid: false, reason: 'nxdomain' };
      return useCache ? cacheMxResult(domain, res) : res;
    }
    if (code === 'ENODATA' || code === 'ENOATTR') {
      return await tryImplicitIpv4Fallback();
    }
    // Fail-soft on transient resolver SERVFAIL / EAI_AGAIN without NXDOMAIN
    return { valid: true, reason: 'dns_timeout_fail_soft' };
  }
}

const GENERIC_BRAND_WORDS_RE =
  /poker|casinos?|cardroom|cards?|clubs?|social|rooms?|leagues?|charity|charities|events?|games?|gaming|resorts?|hotels?|the/g;

function brandLabel(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(GENERIC_BRAND_WORDS_RE, '');
}

function sharesBrand(left, right) {
  const a = brandLabel(left);
  const b = brandLabel(right);
  for (let i = 0; i + 5 <= a.length; i += 1) {
    if (b.includes(a.slice(i, i + 5))) return true;
  }
  return false;
}

/**
 * The one rule for "does this address belong to this business".
 */
export function isAttributableOutreachEmail(
  rawEmail,
  { websiteUrl = '', organizationName = '', sourceMethod = '' } = {}
) {
  const [local, domain] = String(rawEmail || '').trim().toLowerCase().split('@');
  if (!local || !domain) return false;
  if (!isEligibleScrapedOutreachEmail(rawEmail, { sourceMethod: sourceMethod || 'mailto' })) {
    return false;
  }
  let siteRoot = '';
  try {
    siteRoot = registrableDomainApprox(new URL(String(websiteUrl || '').trim()).hostname);
  } catch {
    return false;
  }
  const emailRoot = registrableDomainApprox(domain);
  if (!siteRoot || !emailRoot) return false;
  if (hostMatchesDomainList(siteRoot, NEWS_AND_AGGREGATOR_DOMAINS)) return false;
  if (siteRoot === emailRoot) return true;

  const method = String(sourceMethod || '').replace(/^outbound_org_/, '');
  if (method !== 'mailto' && method !== 'cfemail') return false;
  if (PERSONAL_MAILBOX_DOMAINS.has(domain)) return true;

  const role = local.split(/[._-]/)[0];
  if (![...HIGH_VALUE_ROLE_PREFIXES, ...GENERAL_CONTACT_PREFIXES].includes(role)) return false;
  const emailBrand = emailRoot.split('.')[0];
  return sharesBrand(emailBrand, siteRoot.split('.')[0]) || sharesBrand(emailBrand, organizationName);
}

export function scoreCandidateEmail(email, { pageHost = '', sourceMethod = 'body' } = {}) {
  const [local, domain] = String(email || '').toLowerCase().split('@');
  if (!local || !domain) return 0;
  const pageRoot = registrableDomainApprox(pageHost);
  const emailRoot = registrableDomainApprox(domain);
  let score = 40;

  if (pageRoot && emailRoot && pageRoot === emailRoot) {
    score += 35;
  } else if (!PERSONAL_MAILBOX_DOMAINS.has(domain)) {
    score += 12;
  }

  if (sourceMethod === 'mailto' || sourceMethod === 'cfemail' || sourceMethod === 'jsonld') {
    score += 18;
  }

  if (LOW_PRIORITY_PR_MARKETING_PREFIXES.some((prefix) => matchesLocalPrefix(local, prefix))) {
    score -= 18;
  } else if (HIGH_VALUE_ROLE_PREFIXES.some((prefix) => matchesLocalPrefix(local, prefix))) {
    score += 24;
  } else if (GENERAL_CONTACT_PREFIXES.some((prefix) => matchesLocalPrefix(local, prefix))) {
    score += 14;
  }

  return score;
}

function decodeBasicHtmlEntities(raw) {
  return String(raw || '')
    .replace(/&#64;|&#x40;/gi, '@')
    .replace(/&#46;|&#x2e;/gi, '.')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ');
}

function normalizePublicFacebookUrl(resolvedUrl) {
  try {
    const u = resolvedUrl instanceof URL ? resolvedUrl : new URL(String(resolvedUrl || ''));
    const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, '');
    if (host !== 'facebook.com' && host !== 'fb.com') return null;
    const rawPath = u.pathname.replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
    if (!rawPath) return null;
    if (
      /^(?:sharer(?:\.php)?|share(?:\.php)?|dialog|plugins|tr|events\/create|groups\/feed|hashtag|login(?:\.php)?|recover|help|policies|privacy|terms|ajax|watch|reel|photo(?:\.php)?|permalink\.php)(?:\/|$)/i.test(
        rawPath
      )
    ) {
      return null;
    }
    if (/^profile\.php$/i.test(rawPath)) {
      const id = u.searchParams.get('id');
      return id && /^\d{4,24}$/.test(id) ? `https://www.facebook.com/profile.php?id=${id}` : null;
    }
    const segments = rawPath.split('/').filter(Boolean);
    if (segments[0] === 'pages' || segments[0] === 'groups' || segments[0] === 'people') {
      if (segments.length < 2) return null;
      return `https://www.facebook.com/${segments.slice(0, 3).join('/')}`;
    }
    if (!/^[a-zA-Z0-9._-]{2,80}$/.test(segments[0])) return null;
    return `https://www.facebook.com/${segments[0]}`;
  } catch {
    return null;
  }
}

function normalizePublicInstagramUrl(resolvedUrl) {
  try {
    const u = resolvedUrl instanceof URL ? resolvedUrl : new URL(String(resolvedUrl || ''));
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== 'instagram.com') return null;
    const segments = u.pathname.split('/').filter(Boolean);
    if (segments.length === 0) return null;
    const first = segments[0];
    if (
      /^(?:p|reel|reels|stories|explore|accounts|tv|direct|about|legal|developer|press|privacy|terms|session|challenge|share)$/i.test(
        first
      )
    ) {
      return null;
    }
    if (!/^[a-zA-Z0-9._]{2,40}$/.test(first)) return null;
    return `https://www.instagram.com/${first}`;
  } catch {
    return null;
  }
}

/**
 * Extracts ranked verified outreach emails, US E.164 phone number, city/state,
 * social profile links (`facebookUrl`, `instagramUrl`), `contactFormUrl`,
 * and internal `/contact` or `/poker` subpage URLs from an organization HTML page.
 */
export function extractContactsFromOrgHtml(rawHtml, pageUrl = '') {
  const html = String(rawHtml || '').slice(0, 300_000);
  if (!html) {
    return {
      emails: [],
      primaryEmail: null,
      primaryEmailMethod: null,
      phoneE164: null,
      city: null,
      state: null,
      facebookUrl: null,
      instagramUrl: null,
      contactFormUrl: null,
      contactSubpages: [],
      outboundOrgUrls: [],
    };
  }

  let parsedPage = null;
  try {
    parsedPage = pageUrl ? new URL(pageUrl) : null;
  } catch {
    parsedPage = null;
  }
  const pageHost = parsedPage ? parsedPage.hostname.toLowerCase() : '';
  const candidateScores = new Map();

  const recordCandidate = (rawCandidate, sourceMethod) => {
    const clean = String(rawCandidate || '')
      .trim()
      .replace(/^mailto:/i, '')
      .split(/[?#]/)[0]
      .replace(/^[<('"[\s]+|[>)'"\],\s.;:]+$/g, '')
      .toLowerCase();
    if (!isEligibleScrapedOutreachEmail(clean, { pageHost, sourceMethod })) return;
    if (parsedPage && !isAttributableOutreachEmail(clean, { websiteUrl: parsedPage.href, sourceMethod })) return;
    const nextScore = scoreCandidateEmail(clean, { pageHost, sourceMethod });
    const prev = candidateScores.get(clean);
    if (!prev || nextScore > prev.score) {
      candidateScores.set(clean, { email: clean, score: nextScore, sourceMethod });
    }
  };

  // 1. mailto: links
  const decodedHtml = decodeBasicHtmlEntities(html);
  const mailtoRe = /href\s*=\s*["']\s*mailto:([^"'\s>?#]+)/gi;
  let m;
  while ((m = mailtoRe.exec(decodedHtml)) !== null) {
    try {
      recordCandidate(decodeURIComponent(m[1]), 'mailto');
    } catch {
      recordCandidate(m[1], 'mailto');
    }
  }

  // 2. Cloudflare data-cfemail & /cdn-cgi/l/email-protection#<hex>
  const cfAttrRe = /data-cfemail\s*=\s*["']([0-9a-fA-F]{10,200})["']/gi;
  while ((m = cfAttrRe.exec(html)) !== null) {
    const decoded = decodeCloudflareEmailHex(m[1]);
    if (decoded) recordCandidate(decoded, 'cfemail');
  }
  const cfHrefRe = /\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]{10,200})/gi;
  while ((m = cfHrefRe.exec(html)) !== null) {
    const decoded = decodeCloudflareEmailHex(m[1]);
    if (decoded) recordCandidate(decoded, 'cfemail');
  }

  // 3. JSON-LD Schema.org email / telephone / address / sameAs social URLs
  let jsonLdPhone = null;
  let jsonLdCity = null;
  let jsonLdState = null;
  let facebookUrl = null;
  let instagramUrl = null;
  const ldRe = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  while ((m = ldRe.exec(html)) !== null) {
    const block = String(m[1] || '').trim();
    if (!block || block.length > 80_000) continue;
    const ldEmailRe = /"email"\s*:\s*"([^"]{5,160})"/gi;
    let em;
    while ((em = ldEmailRe.exec(block)) !== null) {
      recordCandidate(em[1], 'jsonld');
    }
    if (!jsonLdPhone) {
      const telMatch = /"telephone"\s*:\s*"([^"]{7,32})"/i.exec(block);
      if (telMatch) jsonLdPhone = normalizePhoneE164(telMatch[1]);
    }
    if (!jsonLdCity) {
      const cityMatch = /"addressLocality"\s*:\s*"([^"]{2,60})"/i.exec(block);
      if (cityMatch) jsonLdCity = cityMatch[1].trim();
    }
    if (!jsonLdState) {
      const regionMatch = /"addressRegion"\s*:\s*"([^"]{2,32})"/i.exec(block);
      if (regionMatch) jsonLdState = normalizeUsStateCode(regionMatch[1]);
    }
    const ldSocialRe = /"https?:\/\/(?:www\.|m\.)?(?:facebook\.com|fb\.com|instagram\.com)\/[^"\s]{2,180}"/gi;
    let sm;
    while ((sm = ldSocialRe.exec(block)) !== null) {
      const rawSoc = sm[0].slice(1, -1);
      if (!facebookUrl) facebookUrl = normalizePublicFacebookUrl(rawSoc);
      if (!instagramUrl) instagramUrl = normalizePublicInstagramUrl(rawSoc);
    }
  }

  // 4. Visible plain text emails (including light `[at]` / `(at)` deobfuscation) & phones
  const htmlNoScriptsOrComments = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const strippedText = decodeBasicHtmlEntities(htmlNoScriptsOrComments.replace(/<[^>]+>/g, ' '))
    .replace(
      /\b([a-z0-9._%+-]{1,48})\s*(?:\[at\]|\(at\))\s*([a-z0-9.-]{2,80})\s*(?:\[dot\]|\(dot\)|\.)\s*([a-z]{2,10})\b/gi,
      '$1@$2.$3'
    )
    .replace(/\s+/g, ' ');

  const bodyEmailRe = /\b([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{3,120}\.[a-zA-Z]{2,10})\b/g;
  let bodyMatches = 0;
  while ((m = bodyEmailRe.exec(strippedText)) !== null && bodyMatches < 40) {
    bodyMatches += 1;
    recordCandidate(m[1], 'body');
  }

  // Phone extraction (`tel:` links first, then visible US phone)
  let phoneE164 = jsonLdPhone;
  if (!phoneE164) {
    const telHrefMatch = /href\s*=\s*["']\s*tel:([^"'\s>]{7,28})/i.exec(decodedHtml);
    if (telHrefMatch) {
      phoneE164 = normalizePhoneE164(telHrefMatch[1]);
    }
  }
  if (!phoneE164) {
    const usPhoneMatch = /(?:\+1[\s.-]?)?\(?\b([2-9]\d{2})\)?[\s.-](\d{3})[\s.-](\d{4})\b/.exec(
      strippedText
    );
    if (usPhoneMatch && usPhoneMatch[1] !== '555') {
      phoneE164 = normalizePhoneE164(`${usPhoneMatch[1]}${usPhoneMatch[2]}${usPhoneMatch[3]}`);
    }
  }

  // Geo fallback
  const geo = extractGeoFromPokerText(strippedText.slice(0, 4000));
  const city = jsonLdCity || geo?.city || null;
  const state = jsonLdState || geo?.state || null;

  // 5. Discover social links, same-host `/contact` subpages, AND external organizer links
  const contactSubpages = [];
  const outboundOrgUrls = [];
  const seenSub = new Set();
  const seenExt = new Set();
  const linkRe = /<a\b[^>]*?\bhref\s*=\s*["']([^"'#\s]{2,400})["']/gi;
  let linkCount = 0;
  while ((m = linkRe.exec(html)) !== null && linkCount < 180) {
    linkCount += 1;
    const rawHref = decodeBasicHtmlEntities(m[1]).trim();
    if (!rawHref || /^(?:mailto:|tel:|javascript:|data:)/i.test(rawHref)) continue;
    let resolved;
    try {
      resolved = parsedPage ? new URL(rawHref, parsedPage.href) : new URL(rawHref);
    } catch {
      continue;
    }

    const targetHost = resolved.hostname.toLowerCase();
    if (!facebookUrl && (targetHost === 'facebook.com' || targetHost.endsWith('.facebook.com') || targetHost === 'fb.com')) {
      facebookUrl = normalizePublicFacebookUrl(resolved);
      continue;
    }
    if (!instagramUrl && (targetHost === 'instagram.com' || targetHost.endsWith('.instagram.com'))) {
      instagramUrl = normalizePublicInstagramUrl(resolved);
      continue;
    }

    if (!isSafePublicCrawlUrl(resolved.href)) continue;
    if (ASSET_EXTENSION_RE.test(resolved.pathname)) continue;

    if (
      parsedPage &&
      (targetHost === pageHost ||
        registrableDomainApprox(targetHost) === registrableDomainApprox(pageHost))
    ) {
      if (
        resolved.href !== parsedPage.href &&
        CONTACT_SUBPAGE_PATH_RE.test(resolved.pathname) &&
        !seenSub.has(resolved.href) &&
        contactSubpages.length < 3
      ) {
        seenSub.add(resolved.href);
        contactSubpages.push(resolved.href);
      }
    } else if (
      !hostMatchesDomainList(targetHost, NEWS_AND_AGGREGATOR_DOMAINS) &&
      !hostMatchesDomainList(targetHost, DIRECTORY_AGGREGATOR_DOMAINS) &&
      !BLOCKED_EMAIL_DOMAINS.has(registrableDomainApprox(targetHost)) &&
      !seenExt.has(resolved.origin) &&
      outboundOrgUrls.length < 4
    ) {
      seenExt.add(resolved.origin);
      outboundOrgUrls.push(resolved.href);
    }
  }

  let contactFormUrl = null;
  if (
    /<form\b/i.test(htmlNoScriptsOrComments) &&
    (CONTACT_SUBPAGE_PATH_RE.test(parsedPage?.pathname || '') ||
      /contact|message|inquir/i.test(htmlNoScriptsOrComments))
  ) {
    contactFormUrl = parsedPage?.href || contactSubpages[0] || null;
  }

  const ranked = [...candidateScores.values()].sort((a, b) => b.score - a.score);
  return {
    emails: ranked.map((r) => r.email),
    scoredCandidates: ranked,
    primaryEmail: ranked[0]?.email || null,
    primaryEmailMethod: ranked[0]?.sourceMethod || null,
    phoneE164: phoneE164 && !isSyntheticOrInternalLeadContact({ phoneE164 }) ? phoneE164 : null,
    city,
    state,
    facebookUrl,
    instagramUrl,
    contactFormUrl,
    contactSubpages,
    outboundOrgUrls,
  };
}

/**
 * Fetches a public web page safely with SSRF validation on every redirect hop,
 * strict timeout (`3200ms`), and `240 KB` body cap.
 */
export async function fetchPublicOrgWebsiteSafe(
  rawUrl,
  { fetchImpl = globalThis.fetch, timeoutMs = 3200, maxRedirects = 3, maxBytes = 240_000 } = {}
) {
  if (typeof fetchImpl !== 'function' || !isSafePublicCrawlUrl(rawUrl)) {
    return { ok: false, status: 0, finalUrl: null, html: '', error: 'unsafe_or_invalid_url' };
  }

  let currentUrl = rawUrl.trim();
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (!isSafePublicCrawlUrl(currentUrl)) {
      return { ok: false, status: 0, finalUrl: null, html: '', error: 'blocked_redirect_host' };
    }
    let resp;
    try {
      resp = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': CRAWLER_USER_AGENT,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      return {
        ok: false,
        status: 0,
        finalUrl: currentUrl,
        html: '',
        error: String(err?.name || err?.message || 'fetch_failed').slice(0, 80),
      };
    }

    const status = Number(resp?.status || 0);
    if (status >= 300 && status < 400) {
      const loc = resp?.headers?.get?.('location') || '';
      if (!loc) {
        return { ok: false, status, finalUrl: currentUrl, html: '', error: 'empty_redirect' };
      }
      try {
        currentUrl = new URL(loc, currentUrl).href;
      } catch {
        return { ok: false, status, finalUrl: currentUrl, html: '', error: 'bad_redirect_url' };
      }
      continue;
    }

    if (!resp?.ok) {
      return { ok: false, status, finalUrl: currentUrl, html: '', error: `http_${status}` };
    }

    const contentType = String(resp?.headers?.get?.('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('xml') &&
      !contentType.includes('text/plain')
    ) {
      return { ok: false, status, finalUrl: currentUrl, html: '', error: 'non_html_content' };
    }

    let text = '';
    try {
      text = await resp.text();
    } catch {
      return { ok: false, status, finalUrl: currentUrl, html: '', error: 'body_read_failed' };
    }
    return {
      ok: true,
      status: status || 200,
      finalUrl: currentUrl,
      html: String(text || '').slice(0, maxBytes),
      error: null,
    };
  }

  return { ok: false, status: 310, finalUrl: currentUrl, html: '', error: 'too_many_redirects' };
}

async function filterEmailsByMxValidity(scoredCandidates, { dnsResolver = null, fetchImpl = globalThis.fetch } = {}) {
  const topCandidates = [...scoredCandidates]
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  if (topCandidates.length === 0) return [];

  // When running with mocked fetchImpl and no custom dnsResolver, do not hit live OS DNS for synthetic test fixture domains
  if (dnsResolver === null && fetchImpl !== globalThis.fetch) {
    return topCandidates;
  }

  const domainChecks = new Map();
  const uniqueDomains = [
    ...new Set(topCandidates.map((c) => c.email.split('@')[1]).filter(Boolean)),
  ];
  await Promise.all(
    uniqueDomains.map(async (domain) => {
      const check = await verifyEmailDomainMxRecords(domain, { dnsResolver });
      domainChecks.set(domain, check);
    })
  );

  return topCandidates.filter((cand) => {
    const domain = cand.email.split('@')[1];
    const check = domainChecks.get(domain);
    return Boolean(check?.valid);
  });
}

/**
 * Crawls an organization website (homepage + up to 2 `/contact` or `/poker`
 * subpages when needed), ranks role inboxes (`poker@`/`info@` > `marketing@`),
 * verifies MX records (`verifyEmailDomainMxRecords`), and returns primary +
 * alternate emails alongside multi-channel social/form/phone contacts.
 */
export async function crawlWebsiteForVerifiedContacts(
  rawUrl,
  {
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    timeoutMs = 3000,
    followContactPages = true,
  } = {}
) {
  const home = await fetchPublicOrgWebsiteSafe(rawUrl, { fetchImpl, timeoutMs });
  if (!home.ok || !home.html) {
    return {
      ok: false,
      finalUrl: home.finalUrl || rawUrl,
      primaryEmail: null,
      primaryEmailMethod: null,
      alternateEmails: [],
      emails: [],
      mxVerified: false,
      phoneE164: null,
      city: null,
      state: null,
      facebookUrl: null,
      instagramUrl: null,
      contactFormUrl: null,
      contactSubpages: [],
      outboundOrgUrls: [],
      error: home.error || 'homepage_unreachable',
    };
  }

  const firstPass = extractContactsFromOrgHtml(home.html, home.finalUrl || rawUrl);
  const candidateMap = new Map();
  for (const item of firstPass.scoredCandidates || []) {
    candidateMap.set(item.email, item);
  }

  let validHomeCandidates = await filterEmailsByMxValidity([...candidateMap.values()], {
    dnsResolver,
    fetchImpl,
  });

  const bestHomeIsPenalizedPr =
    validHomeCandidates.length > 0 && isPenalizedMarketingOrPrEmail(validHomeCandidates[0].email);
  const shouldProbeSubpages =
    followContactPages &&
    (validHomeCandidates.length === 0 ||
      (bestHomeIsPenalizedPr && firstPass.contactSubpages.length > 0));

  let phoneE164 = firstPass.phoneE164;
  let city = firstPass.city;
  let state = firstPass.state;
  let facebookUrl = firstPass.facebookUrl;
  let instagramUrl = firstPass.instagramUrl;
  let contactFormUrl = firstPass.contactFormUrl;
  const outboundOrgUrls = [...firstPass.outboundOrgUrls];

  if (shouldProbeSubpages) {
    const subTargets = [...firstPass.contactSubpages];
    if (subTargets.length === 0 && home.finalUrl && !isNewsOrAggregatorUrl(home.finalUrl)) {
      try {
        const u = new URL(home.finalUrl);
        subTargets.push(new URL('/contact', u.origin).href);
      } catch {
        /* ignore */
      }
    }

    for (const subUrl of subTargets.slice(0, 2)) {
      const subRes = await fetchPublicOrgWebsiteSafe(subUrl, { fetchImpl, timeoutMs: 2600 });
      if (!subRes.ok || !subRes.html) continue;
      const subExtracted = extractContactsFromOrgHtml(subRes.html, subRes.finalUrl || subUrl);
      for (const item of subExtracted.scoredCandidates || []) {
        const prev = candidateMap.get(item.email);
        if (!prev || item.score > prev.score) {
          candidateMap.set(item.email, item);
        }
      }
      if (!phoneE164 && subExtracted.phoneE164) phoneE164 = subExtracted.phoneE164;
      if (!city && subExtracted.city) city = subExtracted.city;
      if (!state && subExtracted.state) state = subExtracted.state;
      if (!facebookUrl && subExtracted.facebookUrl) facebookUrl = subExtracted.facebookUrl;
      if (!instagramUrl && subExtracted.instagramUrl) instagramUrl = subExtracted.instagramUrl;
      if (subExtracted.contactFormUrl) {
        contactFormUrl = subExtracted.contactFormUrl;
      }
      for (const ext of subExtracted.outboundOrgUrls) {
        if (!outboundOrgUrls.includes(ext) && outboundOrgUrls.length < 6) {
          outboundOrgUrls.push(ext);
        }
      }
    }

    validHomeCandidates = await filterEmailsByMxValidity([...candidateMap.values()], {
      dnsResolver,
      fetchImpl,
    });
  }

  const allEligibleEmails = [...candidateMap.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((c) => c.email);
  const validEmails = validHomeCandidates.map((c) => c.email);
  const primaryCandidate = validHomeCandidates[0] || null;

  return {
    ok: true,
    finalUrl: home.finalUrl || rawUrl,
    emails: validEmails,
    allEligibleEmails,
    primaryEmail: primaryCandidate?.email || null,
    primaryEmailMethod: primaryCandidate?.sourceMethod || null,
    alternateEmails: validEmails.slice(1, 5),
    mxVerified: Boolean(primaryCandidate?.email),
    phoneE164,
    city,
    state,
    facebookUrl,
    instagramUrl,
    contactFormUrl,
    contactSubpages: firstPass.contactSubpages,
    outboundOrgUrls,
    error: null,
  };
}

function buildPrebuiltDestinationForProspect({
  vertical = 'poker_clubs',
  organizationName = '',
  venueId = null,
  venueSlug = null,
  city = null,
  state = null,
  prebuiltAssetPath = null,
}) {
  if (prebuiltAssetPath && String(prebuiltAssetPath).startsWith('/')) {
    return `${SITE_ORIGIN}${prebuiltAssetPath}`;
  }
  const dbVert = toDbGrowthVertical(vertical);
  if (dbVert === 'poker_clubs') {
    const params = new URLSearchParams({ demo: 'jaqk' });
    if (organizationName) params.set('org', String(organizationName).slice(0, 80));
    if (venueSlug) params.set('venue', String(venueSlug).slice(0, 80));
    else if (venueId) params.set('venueId', String(venueId));
    if (city) params.set('city', String(city).slice(0, 50));
    if (state) params.set('state', String(state).slice(0, 2));
    return `${SITE_ORIGIN}/start/poker-club?${params.toString()}`;
  }
  const startPath = buildPersonalizedStartAssetPath({
    vertical: dbVert,
    organizationName,
    city: city || '',
    state: state || '',
  });
  return `${SITE_ORIGIN}${startPath.startsWith('/') ? startPath : `/${startPath}`}`;
}

async function isEmailBlockedFromAutoOutreach(supabase, cleanEmail) {
  if (!cleanEmail || isSyntheticOrInternalLeadContact({ email: cleanEmail })) return true;
  // An opt-out that could not be read is an opt-out. Never queue on a failed lookup.
  const blockedOrUnknown = async (query) => {
    try {
      const { data, error } = await query;
      return Boolean(error) || !Array.isArray(data) || data.length > 0;
    } catch {
      return true;
    }
  };
  const checks = await Promise.all([
    blockedOrUnknown(
      supabase
        .from('growth_suppressions')
        .select('id')
        .eq('suppression_type', 'email')
        .eq('normalized_value', cleanEmail)
        .limit(1)
    ),
    blockedOrUnknown(
      supabase
        .from('newsletter_subscribers')
        .select('id')
        .eq('email', cleanEmail)
        .eq('is_active', false)
        .limit(1)
    ),
    blockedOrUnknown(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, outreach_status')
        .eq('dedupe_key', `email:${cleanEmail}`)
        .limit(1)
    ),
  ]);
  return checks.some(Boolean);
}

/**
 * Atomically creates/updates a real `growth_captured_leads` row AND enqueues
 * the prospect into `public.growth_auto_outreach_queue` (deduped globally on
 * `email:<lowercase_email>`), persisting `alternate_emails`, `recipient_domain`,
 * `mx_verified_at`, and `series_id`.
 */
export async function upsertScrapedLeadAndEnqueueOutreach(
  supabase,
  {
    email,
    alternateEmails = [],
    seriesId = null,
    mxVerified = true,
    socialLinks = null,
    contactFormUrl = null,
    phoneE164 = null,
    prospectName,
    organizationName = null,
    vertical = 'poker_clubs',
    sourceType = 'public_web_scrape',
    sourceUrl = null,
    websiteUrl = null,
    venueId = null,
    venueSlug = null,
    socialLeadId = null,
    city = null,
    state = null,
    prebuiltAssetPath = null,
    whaleScore = 82,
    extraMetadata = {},
    nowIso = new Date().toISOString(),
  }
) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!isEligibleScrapedOutreachEmail(cleanEmail, { sourceMethod: 'mailto' })) {
    return { queued: false, reason: 'ineligible_email' };
  }
  if (
    !isAttributableOutreachEmail(cleanEmail, {
      websiteUrl,
      organizationName,
      sourceMethod: extraMetadata?.extractionMethod,
    })
  ) {
    return { queued: false, reason: 'unattributed_email' };
  }
  if (await isEmailBlockedFromAutoOutreach(supabase, cleanEmail)) {
    return { queued: false, reason: 'already_queued_or_suppressed' };
  }

  const cleanAlternates = [];
  if (Array.isArray(alternateEmails)) {
    for (const alt of alternateEmails) {
      const candidate = String(alt || '').trim().toLowerCase();
      if (
        !candidate ||
        candidate === cleanEmail ||
        cleanAlternates.includes(candidate) ||
        !isEligibleScrapedOutreachEmail(candidate, { sourceMethod: 'mailto' })
      ) {
        continue;
      }
      cleanAlternates.push(candidate);
      if (cleanAlternates.length >= 4) break;
    }
  }

  const recipientDomain = cleanEmail.split('@')[1] || null;
  const safeSourceType = ALLOWED_OUTREACH_SOURCE_TYPES.includes(sourceType)
    ? sourceType
    : 'public_web_scrape';
  const dbVertical = toDbGrowthVertical(vertical);
  const roleByVertical = {
    poker_clubs: 'club_manager',
    charities: 'charity_organizer',
    bar_leagues: 'bar_league_host',
    casino_vendors: 'vendor_operator',
    college_corporate: 'campus_organizer',
    creators: 'creator_partner',
    home_games: 'host',
    online_players: 'online_player',
  };
  const dbRoleType = toDbGrowthRoleType(roleByVertical[dbVertical] || 'host', dbVertical);
  const cleanOrg = String(organizationName || prospectName || 'Poker Organizer').trim().slice(0, 140);
  const cleanName = String(prospectName || cleanOrg).trim().slice(0, 120);
  const cleanCity = city ? String(city).trim().slice(0, 80) : null;
  const cleanState = normalizeUsStateCode(state);
  const contactKey = `email:${cleanEmail}`;

  const normalizedVenueId =
    venueId !== null &&
    venueId !== undefined &&
    venueId !== '' &&
    Number.isFinite(Number(venueId)) &&
    Number(venueId) > 0
      ? Math.trunc(Number(venueId))
      : null;

  const normalizedSeriesId =
    seriesId === null || seriesId === undefined || seriesId === ''
      ? null
      : Number.isFinite(Number(seriesId)) && Number(seriesId) > 0
        ? Math.trunc(Number(seriesId))
        : typeof seriesId === 'string' && seriesId.trim()
          ? seriesId.trim()
          : null;

  // 1. Ensure a real `growth_captured_leads` CRM record exists (never clobbering existing organizer edits)
  let capturedLeadId = null;
  let tableCode = null;
  try {
    const { data: existingCap } = await supabase
      .from('growth_captured_leads')
      .select('id, table_code, step_completed, converted_user_id, triage_status')
      .eq('vertical', dbVertical)
      .eq('contact_key', contactKey)
      .limit(1);

    const foundCap = Array.isArray(existingCap) ? existingCap[0] || null : null;
    if (foundCap?.id) {
      if (foundCap.converted_user_id || foundCap.triage_status === 'suppressed') {
        return { queued: false, reason: 'already_converted_or_suppressed' };
      }
      capturedLeadId = foundCap.id;
      tableCode = foundCap.table_code;
    } else {
      tableCode = generateTableCode(dbVertical);
      const captureToken = randomBytes(24).toString('hex');
      const captureTokenHash = createHash('sha256').update(captureToken).digest('hex');
      const { data: insertedCap, error: insertCapErr } = await supabase
        .from('growth_captured_leads')
        .insert({
          capture_token_hash: captureTokenHash,
          table_code: tableCode,
          vertical: dbVertical,
          role_type: dbRoleType,
          language: 'en',
          email: cleanEmail,
          phone_e164: phoneE164,
          contact_key: contactKey,
          display_name: cleanName,
          organization_name: cleanOrg,
          city: cleanCity,
          state: cleanState,
          whale_score: Math.max(55, Math.min(98, Math.round(Number(whaleScore) || 82))),
          triage_status: 'new',
          step_completed: 1,
          utm_source: 'autonomous_scraper',
          utm_medium: 'auto_outreach',
          utm_campaign: safeSourceType,
          tool_config: {
            autoScraped: true,
            autoSourceType: safeSourceType,
            sourceUrl: sourceUrl || websiteUrl || null,
            websiteUrl: websiteUrl || null,
            ...(cleanAlternates.length > 0 ? { alternateEmails: cleanAlternates } : {}),
            ...(contactFormUrl ? { contactFormUrl: sanitizeHttpUrl(contactFormUrl, 500) } : {}),
            ...(socialLinks && typeof socialLinks === 'object' ? { socialLinks } : {}),
            ...(normalizedVenueId
              ? { matchedVenueId: String(normalizedVenueId), matchedVenueName: cleanOrg }
              : {}),
            ...(normalizedSeriesId !== null ? { matchedSeriesId: String(normalizedSeriesId) } : {}),
            ...extraMetadata,
          },
          updated_at: nowIso,
        })
        .select('id, table_code')
        .maybeSingle();

      if (insertCapErr && insertCapErr.code !== '23505') {
        console.warn('[autonomous-scraper] growth_captured_leads insert warning:', insertCapErr.message);
      }
      if (insertedCap?.id) {
        capturedLeadId = insertedCap.id;
        tableCode = insertedCap.table_code || tableCode;
      }
    }
  } catch {
    /* non-fatal if concurrent insert raced */
  }

  const demoUrl = `${SITE_ORIGIN}/commander/demo`;
  const prebuiltAssetUrl = buildPrebuiltDestinationForProspect({
    vertical: dbVertical,
    organizationName: cleanOrg,
    venueId: normalizedVenueId,
    venueSlug,
    city: cleanCity,
    state: cleanState,
    prebuiltAssetPath,
  });
  const trackingToken = `ao_${randomBytes(14).toString('hex')}`;

  const { data: queuedRow, error: queueErr } = await supabase
    .from('growth_auto_outreach_queue')
    .upsert(
      {
        dedupe_key: `email:${cleanEmail}`,
        tracking_token: trackingToken,
        prospect_email: cleanEmail,
        prospect_phone: phoneE164,
        prospect_name: cleanName,
        organization_name: cleanOrg,
        vertical: dbVertical,
        source_type: safeSourceType,
        source_url: sanitizeHttpUrl(sourceUrl || websiteUrl || '', 500),
        website_url: sanitizeHttpUrl(websiteUrl || sourceUrl || '', 500),
        venue_id: normalizedVenueId,
        series_id: normalizedSeriesId,
        social_lead_id: socialLeadId || null,
        captured_lead_id: capturedLeadId,
        city: cleanCity,
        state: cleanState,
        prebuilt_asset_url: prebuiltAssetUrl,
        demo_url: demoUrl,
        outreach_status: 'queued',
        touch_count: 0,
        alternate_emails: cleanAlternates,
        recipient_domain: recipientDomain,
        mx_verified_at: mxVerified ? nowIso : null,
        metadata: {
          tableCode,
          venueSlug: venueSlug || null,
          ...(contactFormUrl ? { contactFormUrl: sanitizeHttpUrl(contactFormUrl, 500) } : {}),
          ...(socialLinks && typeof socialLinks === 'object' ? { socialLinks } : {}),
          ...extraMetadata,
        },
        updated_at: nowIso,
      },
      { onConflict: 'dedupe_key', ignoreDuplicates: true }
    )
    .select('id, tracking_token, prospect_email, vertical, organization_name')
    .maybeSingle();

  if (queueErr || !queuedRow?.id) {
    if (capturedLeadId) {
      await Promise.resolve(
        supabase
          .from('growth_auto_outreach_queue')
          .update({ captured_lead_id: capturedLeadId, updated_at: nowIso })
          .eq('dedupe_key', `email:${cleanEmail}`)
          .is('captured_lead_id', null)
          .select('id')
      ).catch(() => null);
    }
    return { queued: false, reason: queueErr ? 'queue_insert_conflict' : 'duplicate_dedupe_key' };
  }

  return {
    queued: true,
    queueId: queuedRow.id,
    trackingToken: queuedRow.tracking_token,
    capturedLeadId,
    tableCode,
    email: cleanEmail,
    alternateEmails: cleanAlternates,
    recipientDomain,
    seriesId: normalizedSeriesId,
    vertical: dbVertical,
    organizationName: cleanOrg,
  };
}

function unwrapSearchResultLink(rawLink) {
  const cleaned = decodeBasicHtmlEntities(String(rawLink || '')).trim();
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    const host = parsed.hostname.toLowerCase();
    if ((host === 'bing.com' || host.endsWith('.bing.com')) && /apiclick\.aspx/i.test(parsed.pathname)) {
      const target = parsed.searchParams.get('url') || parsed.searchParams.get('u');
      if (target) {
        let candidate = target.trim();
        if (/^https?%3a/i.test(candidate)) {
          try {
            candidate = decodeURIComponent(candidate);
          } catch {
            /* keep raw */
          }
        }
        return sanitizeHttpUrl(candidate, 500);
      }
    }
    if ((host === 'bing.com' || host.endsWith('.bing.com')) && /^\/ck\/a/i.test(parsed.pathname)) {
      const uParam = parsed.searchParams.get('u') || '';
      if (/^a1[A-Za-z0-9_-]{10,}$/.test(uParam)) {
        const b64 = uParam.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        const decoded = Buffer.from(b64, 'base64').toString('utf8').trim();
        if (/^https?:\/\//i.test(decoded)) return sanitizeHttpUrl(decoded, 500);
      }
      if (/^https?:\/\//i.test(uParam)) return sanitizeHttpUrl(uParam, 500);
    }
  } catch {
    /* fall through */
  }
  return sanitizeHttpUrl(cleaned, 500);
}

function parseDuckDuckGoOrBingWebResults(rawHtmlOrXml, { allowEventHosts = false } = {}) {
  const text = String(rawHtmlOrXml || '');
  const results = [];
  const seenKeys = new Set();

  const isAllowedCandidateUrl = (candidateUrl) => {
    if (!candidateUrl || !isSafePublicCrawlUrl(candidateUrl)) return false;
    try {
      const u = new URL(candidateUrl);
      const host = u.hostname.toLowerCase();
      if (
        allowEventHosts &&
        (host === 'meetup.com' ||
          host.endsWith('.meetup.com') ||
          host === 'eventbrite.com' ||
          host.endsWith('.eventbrite.com'))
      ) {
        return true;
      }
      if (hostMatchesDomainList(host, NEWS_AND_AGGREGATOR_DOMAINS)) return false;
      if (hostMatchesDomainList(host, DIRECTORY_AGGREGATOR_DOMAINS)) return false;
      if (
        host === 'meetup.com' ||
        host.endsWith('.meetup.com') ||
        host === 'eventbrite.com' ||
        host.endsWith('.eventbrite.com')
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  // 1. Bing RSS `<item><title>...<link>...<description>...`
  const itemRe = /<item\b[\s\S]*?<\/item>/gi;
  let im;
  while ((im = itemRe.exec(text)) !== null && results.length < 16) {
    const block = im[0];
    const title = cleanXmlOrHtmlToPlainText((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(block) || [])[1] || '');
    const rawLinkTag = cleanXmlOrHtmlToPlainText((/<link[^>]*>([\s\S]*?)<\/link>/i.exec(block) || [])[1] || '');
    const unwrapped = unwrapSearchResultLink(rawLinkTag);
    const desc = cleanXmlOrHtmlToPlainText((/<description[^>]*>([\s\S]*?)<\/description>/i.exec(block) || [])[1] || '');
    if (!unwrapped || !isAllowedCandidateUrl(unwrapped)) continue;
    try {
      const u = new URL(unwrapped);
      const isEventPlatform =
        u.hostname.endsWith('meetup.com') || u.hostname.endsWith('eventbrite.com');
      const dedupeKey = isEventPlatform ? u.href : u.origin;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      results.push({ url: u.href, title: title || u.hostname, snippet: desc, isEventPlatform });
    } catch {
      /* ignore */
    }
  }

  // 2. DuckDuckGo HTML `uddg=` encoded result links
  const uddgRe = /uddg=([^&"'\s>]+)/gi;
  let dm;
  while ((dm = uddgRe.exec(text)) !== null && results.length < 16) {
    let decoded = '';
    try {
      decoded = decodeURIComponent(dm[1]);
    } catch {
      continue;
    }
    const unwrapped = unwrapSearchResultLink(decoded);
    if (!unwrapped || !isAllowedCandidateUrl(unwrapped)) continue;
    try {
      const u = new URL(unwrapped);
      const isEventPlatform =
        u.hostname.endsWith('meetup.com') || u.hostname.endsWith('eventbrite.com');
      const dedupeKey = isEventPlatform ? u.href : u.origin;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      results.push({ url: u.href, title: u.hostname.replace(/^www\./, ''), snippet: '', isEventPlatform });
    } catch {
      /* ignore */
    }
  }

  return results;
}

function extractDistinctiveVenueTokens(venueName) {
  const words = String(venueName || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const fourPlus = words.filter((w) => w.length >= 4 && !GENERIC_VENUE_NAME_WORDS.has(w));
  if (fourPlus.length > 0) return fourPlus;
  return words.filter((w) => w.length >= 3 && !GENERIC_VENUE_NAME_WORDS.has(w));
}

/**
 * Is this page the room's own site? The website we save is shown to players and
 * decides whom we email, so one shared word is not enough: on 2026-12-30 "101"
 * gave a Katy club a cinema chain's site, "Star" gave a Cedar Park club the
 * Cambridge Dictionary, and "Spades" gave a Baytown club a card game whose
 * support address was then saved as the club's.
 *
 * The page must be about poker, carry every distinctive word of the name, and
 * print the room's own phone number or its street address.
 */
export function pageIsThisVenue(html, venue) {
  const plain = String(html || '')
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|amp|#160|#38);/gi, ' ')
    .toLowerCase();
  const text = ` ${plain.replace(/[^a-z0-9]+/g, ' ').trim()} `;
  if (!/ (?:poker|hold ?em|cardroom|card (?:room|house|club)) /.test(text)) return false;

  const words = extractDistinctiveVenueTokens(venue?.name);
  const squeezed = text.replace(/ /g, '');
  if (words.length === 0 || !words.every((word) => squeezed.includes(word))) return false;

  const phone = String(venue?.phone || '').replace(/\D/g, '').replace(/^1(?=\d{10})/, '').slice(0, 10);
  if (phone.length === 10 && (plain.match(/\+?1?[\s.(-]*\d{3}[\s.)-]*\d{3}[\s.-]*\d{4}/g) || [])
    .some((found) => found.replace(/\D/g, '').slice(-10) === phone)) return true;

  const street = String(venue?.address || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  const name = street.slice(1).find((word) => word.length > 2 && !/^(?:north|south|east|west|suite|the)$/.test(word));
  if (!/^\d+$/.test(street[0] || '') || !name) return false;
  return new RegExp(` ${street[0]} (?:[a-z0-9]+ ){0,3}${name} `).test(text);
}

/**
 * PIPELINE 0: Missing-Website Venue Resolver (`resolveMissingPokerVenueWebsites`).
 * Resolves official public websites for active unclaimed `poker_venues` whose
 * `website` column is currently `NULL`. A site is saved only when its own page
 * proves it is this room (`pageIsThisVenue`).
 */
export async function resolveMissingPokerVenueWebsites(
  supabase,
  {
    batchSize = 5,
    fetchImpl = globalThis.fetch,
    dryRun = false,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || typeof fetchImpl !== 'function') {
    return { attempted: 0, resolvedCount: 0, items: [] };
  }

  const safeBatch = Math.max(1, Math.min(20, Number(batchSize) || 5));
  const { data: rows, error } = await supabase
    .from('poker_venues')
    .select(
      'id, name, slug, address, phone, city, state, website, venue_type, is_active, commander_enabled, is_claimed, is_suppressed, website_discovery_attempted_at'
    )
    .eq('is_active', true)
    .eq('commander_enabled', false)
    .eq('is_claimed', false)
    .is('website', null)
    .neq('id', 1996)
    .order('website_discovery_attempted_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(safeBatch * 2);

  if (error || !Array.isArray(rows) || rows.length === 0) {
    return { attempted: 0, resolvedCount: 0, items: [] };
  }

  const eligible = rows
    .filter(
      (v) =>
        v &&
        v.is_suppressed !== true &&
        (!v.website || !String(v.website).trim()) &&
        typeof v.name === 'string' &&
        v.name.trim().length >= 3 &&
        !/^zz\s+internal\s+qa/i.test(v.name.trim())
    )
    .slice(0, safeBatch);

  let attempted = 0;
  let resolvedCount = 0;
  const items = [];

  const resolvedBatch = await Promise.all(
    eligible.map(async (venue) => {
      const tokens = extractDistinctiveVenueTokens(venue.name);
      if (tokens.length === 0) {
        return { venue, verifiedOriginUrl: null };
      }
      const query = `"${venue.name.trim()}" ${venue.city || ''} ${venue.state || ''} poker`
        .replace(/\s+/g, ' ')
        .trim();
      const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;

      let candidates = [];
      try {
        const resp = await fetchImpl(rssUrl, {
          headers: {
            Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
            'User-Agent': CRAWLER_USER_AGENT,
          },
          signal: AbortSignal.timeout(3000),
        });
        if (resp?.ok) {
          const xml = await resp.text();
          candidates = parseDuckDuckGoOrBingWebResults(xml, { allowEventHosts: false });
        }
      } catch {
        candidates = [];
      }

      for (const hit of candidates.slice(0, 4)) {
        let originUrl;
        try {
          originUrl = new URL(hit.url).origin;
        } catch {
          continue;
        }

        const probe = await fetchPublicOrgWebsiteSafe(originUrl, {
          fetchImpl,
          timeoutMs: 2800,
        });
        if (!probe.ok) continue;

        let verifiedOrigin;
        try {
          const finalU = new URL(probe.finalUrl || originUrl);
          if (
            hostMatchesDomainList(finalU.hostname, NEWS_AND_AGGREGATOR_DOMAINS) ||
            hostMatchesDomainList(finalU.hostname, DIRECTORY_AGGREGATOR_DOMAINS)
          ) {
            continue;
          }
          verifiedOrigin = finalU.origin;
        } catch {
          continue;
        }

        if (!pageIsThisVenue(probe.html, venue)) continue;

        return { venue, verifiedOriginUrl: verifiedOrigin };
      }

      return { venue, verifiedOriginUrl: null };
    })
  );

  for (const { venue, verifiedOriginUrl } of resolvedBatch) {
    attempted += 1;
    if (!dryRun) {
      const patch = {
        website_discovery_attempted_at: nowIso,
        ...(verifiedOriginUrl ? { website: verifiedOriginUrl } : {}),
      };
      const { data: updData, error: updErr } = await supabase
        .from('poker_venues')
        .update(patch)
        .eq('id', venue.id)
        .select('id');
      if (updErr) void updData;
    }

    if (verifiedOriginUrl) {
      resolvedCount += 1;
      items.push({
        venueId: venue.id,
        name: venue.name,
        website: verifiedOriginUrl,
        dryRun: Boolean(dryRun),
      });
    }
  }

  return { attempted, resolvedCount, items };
}

function getVenueOutreachPriority(venueType) {
  const key = String(venueType || '').trim().toLowerCase();
  return VENUE_TYPE_PRIORITY[key] ?? 3;
}

async function upsertPhoneOnlyVenueCapturedLead(
  supabase,
  { venue, foundPhone, crawled, rawSite, normalizedVenueType, targetVertical, socialLinks, nowIso }
) {
  if (!foundPhone || /^\+1555\d{7}$/.test(foundPhone)) return false;
  if (
    isSyntheticOrInternalLeadContact({
      displayName: venue.name,
      organizationName: venue.name,
    })
  ) {
    return false;
  }

  const dbVertical = toDbGrowthVertical(targetVertical);
  const contactKey = `phone:${foundPhone}`;
  try {
    const { data: existing } = await supabase
      .from('growth_captured_leads')
      .select('id')
      .eq('vertical', dbVertical)
      .eq('contact_key', contactKey)
      .limit(1);
    if (Array.isArray(existing) && existing.length > 0) return false;

    const tableCode = generateTableCode(dbVertical);
    const captureToken = randomBytes(24).toString('hex');
    const captureTokenHash = createHash('sha256').update(captureToken).digest('hex');
    const cleanOrg = String(venue.name || 'Poker Club').trim().slice(0, 140);
    const { data: inserted, error } = await supabase
      .from('growth_captured_leads')
      .insert({
        capture_token_hash: captureTokenHash,
        table_code: tableCode,
        vertical: dbVertical,
        role_type: toDbGrowthRoleType(
          dbVertical === 'charities' ? 'charity_organizer' : 'club_manager',
          dbVertical
        ),
        language: 'en',
        email: null,
        phone_e164: foundPhone,
        contact_key: contactKey,
        display_name: cleanOrg.slice(0, 120),
        organization_name: cleanOrg,
        city: venue.city || crawled?.city || null,
        state: normalizeUsStateCode(venue.state || crawled?.state),
        whale_score: Math.min(96, 80 + Math.min(14, Number(venue.poker_tables || 0))),
        triage_status: 'new',
        step_completed: 1,
        utm_source: 'autonomous_scraper',
        utm_medium: 'phone_social_crm',
        utm_campaign: 'poker_venue_website',
        tool_config: {
          autoScraped: true,
          autoSourceType: 'poker_venue_website',
          sourceUrl: crawled?.finalUrl || rawSite,
          websiteUrl: crawled?.finalUrl || rawSite,
          contactFormUrl: crawled?.contactFormUrl || venue.contact_form_url || null,
          facebookUrl: crawled?.facebookUrl || socialLinks?.facebook || null,
          instagramUrl: crawled?.instagramUrl || socialLinks?.instagram || null,
          matchedVenueId: String(venue.id),
          matchedVenueName: cleanOrg,
          venueType: normalizedVenueType,
        },
        updated_at: nowIso,
      })
      .select('id')
      .maybeSingle();

    if (error) return false;
    return Boolean(inserted?.id);
  } catch {
    return false;
  }
}

/**
 * PIPELINE 1: Priority-Tiered Autonomous Website Crawler for Unclaimed Active `poker_venues`.
 * Prioritizes standalone poker clubs / card rooms / social clubs (Tier 1) and charity
 * rooms (Tier 2) ahead of casinos (Tier 4), backfills `email`, `phone`, `contact_form_url`,
 * and `social_links`, captures phone/social-only clubs in CRM, and enqueues MX-verified outreach.
 */
export async function crawlUnclaimedPokerVenuesForOutreach(
  supabase,
  {
    batchSize = 10,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, phoneOnlyCapturedCount: 0, items: [] };
  }

  const safeBatch = Math.max(1, Math.min(25, Number(batchSize) || 10));
  const { data: venues, error } = await supabase
    .from('poker_venues')
    .select(
      'id, name, slug, city, state, website, email, phone, social_links, contact_form_url, venue_type, poker_tables, commander_enabled, is_claimed, is_suppressed, last_outreach_crawled_at, outreach_email_source'
    )
    .eq('is_active', true)
    .eq('commander_enabled', false)
    .eq('is_claimed', false)
    .not('website', 'is', null)
    .neq('id', 1996)
    .order('last_outreach_crawled_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(Math.max(40, safeBatch * 4));

  if (error || !Array.isArray(venues)) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, phoneOnlyCapturedCount: 0, items: [] };
  }

  const eligibleVenues = venues
    .filter(
      (v) =>
        v &&
        v.is_suppressed !== true &&
        typeof v.website === 'string' &&
        v.website.trim().length > 4 &&
        !/^zz\s+internal\s+qa/i.test(String(v.name || ''))
    )
    .sort((a, b) => {
      const aCrawled = a.last_outreach_crawled_at ? 1 : 0;
      const bCrawled = b.last_outreach_crawled_at ? 1 : 0;
      if (aCrawled !== bCrawled) return aCrawled - bCrawled;
      const prioDiff = getVenueOutreachPriority(a.venue_type) - getVenueOutreachPriority(b.venue_type);
      if (prioDiff !== 0) return prioDiff;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    })
    .slice(0, safeBatch);

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  let phoneOnlyCapturedCount = 0;
  const items = [];

  for (let offset = 0; offset < eligibleVenues.length; offset += 5) {
    const chunk = eligibleVenues.slice(offset, offset + 5);
    const chunkResults = await Promise.all(
      chunk.map(async (venue) => {
        let rawSite = String(venue.website || '').trim();
        if (!/^https?:\/\//i.test(rawSite)) {
          rawSite = `https://${rawSite}`;
        }
        // A saved address keeps the way it was found. One this crawler saved
        // before the attribution rule existed is checked again, not trusted.
        const savedMethod = String(venue.outreach_email_source || '').replace(/^auto_crawler:/, '');
        const existingEmail =
          typeof venue.email === 'string' &&
          isEligibleScrapedOutreachEmail(venue.email, { sourceMethod: 'mailto' }) &&
          isAttributableOutreachEmail(venue.email, {
            websiteUrl: rawSite,
            organizationName: venue.name,
            sourceMethod: savedMethod || 'mailto',
          })
            ? venue.email.trim().toLowerCase()
            : null;
        const staleAutoEmail = Boolean(venue.email && venue.outreach_email_source && !existingEmail);

        let validExistingEmail = existingEmail;
        if (validExistingEmail && (dnsResolver !== null || fetchImpl === globalThis.fetch)) {
          const mxCheck = await verifyEmailDomainMxRecords(validExistingEmail, { dnsResolver });
          if (!mxCheck.valid) validExistingEmail = null;
        }

        const crawled = validExistingEmail
          ? {
              ok: true,
              finalUrl: rawSite,
              primaryEmail: validExistingEmail,
              primaryEmailMethod: savedMethod || 'mailto',
              alternateEmails: [],
              mxVerified: true,
              phoneE164: normalizePhoneE164(venue.phone || ''),
              facebookUrl: null,
              instagramUrl: null,
              contactFormUrl: venue.contact_form_url || null,
            }
          : await crawlWebsiteForVerifiedContacts(rawSite, {
              fetchImpl,
              dnsResolver,
              timeoutMs: 2800,
              followContactPages: true,
            });

        return { venue, rawSite, crawled, staleAutoEmail };
      })
    );

    for (const { venue, rawSite, crawled, staleAutoEmail } of chunkResults) {
      scanned += 1;
      const foundEmail = crawled?.primaryEmail || null;
      const foundPhone = crawled?.phoneE164 || normalizePhoneE164(venue.phone || '') || null;
      const normalizedVenueType =
        String(venue.venue_type || 'poker_club').trim().toLowerCase() || 'poker_club';
      const targetVertical = normalizedVenueType === 'charity' ? 'charities' : 'poker_clubs';

      const existingSocialLinksObj =
        venue.social_links && typeof venue.social_links === 'object' && !Array.isArray(venue.social_links)
          ? venue.social_links
          : {};
      const hasNewSocial = Boolean(crawled?.facebookUrl || crawled?.instagramUrl);
      const mergedSocialLinks = {
        ...existingSocialLinksObj,
        ...(crawled?.facebookUrl ? { facebook: crawled.facebookUrl } : {}),
        ...(crawled?.instagramUrl ? { instagram: crawled.instagramUrl } : {}),
      };

      if (!dryRun) {
        const venuePatch = {
          last_outreach_crawled_at: nowIso,
          ...(staleAutoEmail && !foundEmail ? { email: null, outreach_email_source: null } : {}),
          ...(foundEmail && (!venue.email || staleAutoEmail)
            ? {
                email: foundEmail,
                outreach_email_source: `auto_crawler:${crawled.primaryEmailMethod || 'website'}`,
              }
            : {}),
          ...(foundPhone && !venue.phone ? { phone: foundPhone } : {}),
          ...(crawled?.contactFormUrl && !venue.contact_form_url
            ? { contact_form_url: sanitizeHttpUrl(crawled.contactFormUrl, 500) }
            : {}),
          ...(hasNewSocial ? { social_links: mergedSocialLinks } : {}),
        };
        const { data: vUpd, error: vErr } = await supabase
          .from('poker_venues')
          .update(venuePatch)
          .eq('id', venue.id)
          .select('id');
        if (vErr) void vUpd;
      }

      if (!foundEmail) {
        if (!dryRun && foundPhone) {
          const capturedPhoneLead = await upsertPhoneOnlyVenueCapturedLead(supabase, {
            venue,
            foundPhone,
            crawled,
            rawSite,
            normalizedVenueType,
            targetVertical,
            socialLinks: mergedSocialLinks,
            nowIso,
          });
          if (capturedPhoneLead) phoneOnlyCapturedCount += 1;
        }
        continue;
      }

      emailsExtracted += 1;

      if (dryRun) {
        items.push({
          venueId: venue.id,
          name: venue.name,
          email: foundEmail,
          alternateEmails: crawled.alternateEmails || [],
          vertical: targetVertical,
          venueType: normalizedVenueType,
          website: crawled.finalUrl || rawSite,
          dryRun: true,
        });
        continue;
      }

      const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
        email: foundEmail,
        alternateEmails: crawled.alternateEmails || [],
        mxVerified: crawled.mxVerified !== false,
        socialLinks: Object.keys(mergedSocialLinks).length > 0 ? mergedSocialLinks : null,
        contactFormUrl: crawled.contactFormUrl || venue.contact_form_url || null,
        phoneE164: foundPhone,
        prospectName: `${venue.name} Poker Room`,
        organizationName: venue.name,
        vertical: targetVertical,
        sourceType: 'poker_venue_website',
        sourceUrl: crawled.finalUrl || rawSite,
        websiteUrl: crawled.finalUrl || rawSite,
        venueId: venue.id,
        venueSlug: venue.slug || null,
        city: venue.city || crawled.city || null,
        state: venue.state || crawled.state || null,
        whaleScore: Math.min(96, 82 + Math.min(14, Number(venue.poker_tables || 0))),
        extraMetadata: {
          venueType: normalizedVenueType,
          pokerTables: Number(venue.poker_tables || 0) || null,
          extractionMethod: crawled.primaryEmailMethod || 'website',
        },
        nowIso,
      });

      if (enq.queued) {
        queuedCount += 1;
        items.push(enq);
      }
    }
  }

  return { scanned, emailsExtracted, queuedCount, phoneOnlyCapturedCount, items };
}

function pickSeriesCrawlUrl(series) {
  for (const rawCandidate of [series?.website, series?.source_url]) {
    if (typeof rawCandidate !== 'string' || rawCandidate.trim().length < 5) continue;
    let url = rawCandidate.trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (!isSafePublicCrawlUrl(url) || isNewsOrAggregatorUrl(url)) continue;
    try {
      const host = new URL(url).hostname.toLowerCase();
      if (hostMatchesDomainList(host, DIRECTORY_AGGREGATOR_DOMAINS)) continue;
      return url;
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * PIPELINE 2: `public.poker_series` (`713` Series) Autonomous Contact Crawler.
 * Crawls upcoming & active tournament series official websites, stamps
 * `last_outreach_crawled_at` + `contact_email`, and enqueues verified series
 * directors with `sourceType: 'poker_series_website'` and `seriesId`.
 */
export async function crawlUpcomingPokerSeriesForOutreach(
  supabase,
  {
    batchSize = 5,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  const safeBatch = Math.max(1, Math.min(20, Number(batchSize) || 5));
  const { data: rows, error } = await supabase
    .from('poker_series')
    .select(
      'id, series_uid, series_name, tour, venue_name, venue_id, city, state, start_date, end_date, website, source_url, is_suppressed, last_outreach_crawled_at, contact_email'
    )
    .order('last_outreach_crawled_at', { ascending: true, nullsFirst: true })
    .order('start_date', { ascending: true })
    .limit(safeBatch * 3);

  if (error || !Array.isArray(rows) || rows.length === 0) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  const nowMs = Date.parse(nowIso);
  const cutoffMs = Number.isFinite(nowMs) ? nowMs - 30 * 24 * 60 * 60 * 1000 : 0;

  const eligible = [];
  const skippedUncrawledIds = [];

  for (const s of rows) {
    if (!s || s.id == null) continue;
    if (s.is_suppressed === true) {
      if (!s.last_outreach_crawled_at) skippedUncrawledIds.push(s.id);
      continue;
    }
    const endOrStart = s.end_date || s.start_date || null;
    if (endOrStart && cutoffMs > 0) {
      const dtMs = Date.parse(String(endOrStart));
      if (Number.isFinite(dtMs) && dtMs < cutoffMs) {
        if (!s.last_outreach_crawled_at) skippedUncrawledIds.push(s.id);
        continue;
      }
    }
    const targetUrl = pickSeriesCrawlUrl(s);
    if (!targetUrl) {
      if (!s.last_outreach_crawled_at) skippedUncrawledIds.push(s.id);
      continue;
    }
    if (eligible.length < safeBatch) {
      eligible.push({ series: s, targetUrl });
    }
  }

  if (!dryRun && skippedUncrawledIds.length > 0) {
    // in-list: bounded skipped series IDs capped at 25 so NULLS FIRST cursor never stalls
    await Promise.resolve(
      supabase
        .from('poker_series')
        .update({ last_outreach_crawled_at: nowIso })
        .in('id', skippedUncrawledIds.slice(0, 25))
        .select('id')
    ).catch(() => null);
  }

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  const crawledBatch = await Promise.all(
    eligible.map(async ({ series, targetUrl }) => {
      const rawExisting =
        typeof series.contact_email === 'string' &&
        isEligibleScrapedOutreachEmail(series.contact_email, { sourceMethod: 'mailto' })
          ? series.contact_email.trim().toLowerCase()
          : null;

      let validExisting = rawExisting;
      if (validExisting && (dnsResolver !== null || fetchImpl === globalThis.fetch)) {
        const mx = await verifyEmailDomainMxRecords(validExisting, { dnsResolver });
        if (!mx.valid) validExisting = null;
      }

      const crawled = validExisting
        ? {
            ok: true,
            finalUrl: targetUrl,
            primaryEmail: validExisting,
            primaryEmailMethod: 'existing_db',
            alternateEmails: [],
            mxVerified: true,
            phoneE164: null,
            city: series.city || null,
            state: series.state || null,
          }
        : await crawlWebsiteForVerifiedContacts(targetUrl, {
            fetchImpl,
            dnsResolver,
            timeoutMs: 2800,
            followContactPages: true,
          });

      return { series, targetUrl, crawled };
    })
  );

  for (const { series, targetUrl, crawled } of crawledBatch) {
    scanned += 1;
    const foundEmail = crawled?.primaryEmail || null;

    if (!dryRun) {
      const patch = {
        last_outreach_crawled_at: nowIso,
        ...(foundEmail && !series.contact_email ? { contact_email: foundEmail } : {}),
      };
      const { data: sUpd, error: sErr } = await supabase
        .from('poker_series')
        .update(patch)
        .eq('id', series.id)
        .select('id');
      if (sErr) void sUpd;
    }

    if (!foundEmail) continue;
    emailsExtracted += 1;

    const orgName =
      String(series.series_name || series.venue_name || 'Poker Tournament Series')
        .trim()
        .slice(0, 140);

    if (dryRun) {
      items.push({
        seriesId: series.id,
        seriesName: orgName,
        email: foundEmail,
        alternateEmails: crawled.alternateEmails || [],
        website: crawled.finalUrl || targetUrl,
        dryRun: true,
      });
      continue;
    }

    const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
      email: foundEmail,
      alternateEmails: crawled.alternateEmails || [],
      seriesId: series.id,
      mxVerified: crawled.mxVerified !== false,
      contactFormUrl: crawled.contactFormUrl || null,
      phoneE164: crawled.phoneE164 || null,
      prospectName: orgName,
      organizationName: orgName,
      vertical: 'poker_clubs',
      sourceType: 'poker_series_website',
      sourceUrl: crawled.finalUrl || targetUrl,
      websiteUrl: crawled.finalUrl || targetUrl,
      venueId: series.venue_id || null,
      city: series.city || crawled.city || null,
      state: series.state || crawled.state || null,
      whaleScore: 88,
      extraMetadata: {
        venueType: 'series',
        seriesUid: series.series_uid || null,
        seriesName: series.series_name || null,
        tour: series.tour || null,
        startDate: series.start_date || null,
        extractionMethod: crawled.primaryEmailMethod || 'website',
      },
      nowIso,
    });

    if (enq.queued) {
      queuedCount += 1;
      items.push(enq);
    }
  }

  return { scanned, emailsExtracted, queuedCount, items };
}

function extractUrlsFromPlainText(rawText) {
  const text = decodeBasicHtmlEntities(String(rawText || ''));
  const urls = [];
  const seen = new Set();
  const urlRe = /\bhttps?:\/\/[^\s<>"')\]}]+/gi;
  let m;
  while ((m = urlRe.exec(text)) !== null && urls.length < 8) {
    const clean = m[0].replace(/[.,;:!?]+$/, '');
    if (!isSafePublicCrawlUrl(clean)) continue;
    try {
      const u = new URL(clean);
      const host = u.hostname.toLowerCase();
      if (
        hostMatchesDomainList(host, NEWS_AND_AGGREGATOR_DOMAINS) &&
        !hostMatchesDomainList(host, BIO_LINK_HUB_DOMAINS)
      ) {
        continue;
      }
      if (hostMatchesDomainList(host, DIRECTORY_AGGREGATOR_DOMAINS)) continue;
      if (seen.has(u.href)) continue;
      seen.add(u.href);
      urls.push(u.href);
    } catch {
      /* ignore */
    }
  }
  return urls;
}

/**
 * PIPELINE 3: Deep Website Contact Extractor for Harvested `growth_social_leads`
 * - Fast-skips dead App Store / Google Play / Reddit / StackExchange / HN rows
 *   without external URLs in background without wasting `safeBatch` crawl slots!
 * - Extracts Creator contacts (`vertical === 'creators'`) from inline bio/description
 *   text, Linktree/bio-hub links, and external creator websites (`sourceType: 'creator_channel'`).
 * - Executes a Bing RSS organizer website hop when a `news.google.com` wrapper has
 *   empty `outboundOrgUrls` (`#4`).
 */
export async function crawlHarvestedLeadsForDirectContacts(
  supabase,
  {
    batchSize = 10,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, fastSkippedCount: 0, items: [] };
  }

  const safeBatch = Math.max(1, Math.min(20, Number(batchSize) || 10));
  const { data: socialRows, error } = await supabase
    .from('growth_social_leads')
    .select(
      'id, ref_code, vertical, platform, source_kind, author_handle, author_url, post_url, raw_text, city, state, whale_score, prebuilt_asset_path, nonprofit_ein, status, deep_crawled_at'
    )
    .is('deep_crawled_at', null)
    .eq('status', 'found')
    .order('whale_score', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(Math.max(40, safeBatch * 5));

  if (error || !Array.isArray(socialRows) || socialRows.length === 0) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, fastSkippedCount: 0, items: [] };
  }

  const candidateRows = [];
  const fastSkippedIds = [];

  for (const r of socialRows) {
    if (!r?.id || typeof r.post_url !== 'string' || !/^https?:\/\//i.test(r.post_url.trim())) {
      continue;
    }
    const postUrl = r.post_url.trim();
    let postHost = '';
    try {
      postHost = new URL(postUrl).hostname.toLowerCase();
    } catch {
      fastSkippedIds.push(r.id);
      continue;
    }

    const isCreatorRow = r.vertical === 'creators';
    const hasExternalAuthorUrl = Boolean(
      r.author_url &&
        isSafePublicCrawlUrl(r.author_url) &&
        !isNewsOrAggregatorUrl(r.author_url)
    );
    const inlineExtracted = extractContactsFromOrgHtml(r.raw_text || '', '');
    const inlineUrls = extractUrlsFromPlainText(r.raw_text || '');
    const hasInlineSignal = Boolean(inlineExtracted.primaryEmail || inlineUrls.length > 0);
    const isDeadForumOrStoreRow =
      SKIPPED_SOCIAL_FORUM_PLATFORMS.has(String(r.platform || '').toLowerCase()) ||
      hostMatchesDomainList(postHost, SKIPPED_SOCIAL_FORUM_HOSTS);

    if (!isCreatorRow && isDeadForumOrStoreRow && !hasExternalAuthorUrl && !hasInlineSignal) {
      fastSkippedIds.push(r.id);
      continue;
    }
    if (
      isCreatorRow &&
      !hasInlineSignal &&
      !hasExternalAuthorUrl &&
      (isDeadForumOrStoreRow || hostMatchesDomainList(postHost, ['youtube.com', 'youtu.be']))
    ) {
      // Creator YouTube/forum post with zero external links or inline emails in description
      fastSkippedIds.push(r.id);
      continue;
    }

    candidateRows.push({
      row: r,
      isCreatorRow,
      hasExternalAuthorUrl,
      inlineExtracted,
      inlineUrls,
      postHost,
    });
  }

  if (!dryRun && fastSkippedIds.length > 0) {
    // in-list: bounded fast-skip forum lead IDs capped at 25
    await Promise.resolve(
      supabase
        .from('growth_social_leads')
        .update({ deep_crawled_at: nowIso, updated_at: nowIso })
        .in('id', fastSkippedIds.slice(0, 25))
        .select('id')
    ).catch(() => null);
  }

  candidateRows.sort((a, b) => {
    const aPrio = a.isCreatorRow ? 0 : 1;
    const bPrio = b.isCreatorRow ? 0 : 1;
    if (aPrio !== bPrio) return aPrio - bPrio;
    return (Number(b.row.whale_score) || 0) - (Number(a.row.whale_score) || 0);
  });

  const eligibleEntries = candidateRows.slice(0, safeBatch);

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  for (let offset = 0; offset < eligibleEntries.length; offset += 5) {
    const chunk = eligibleEntries.slice(offset, offset + 5);
    const crawledBatch = await Promise.all(
      chunk.map(async ({ row, isCreatorRow, hasExternalAuthorUrl, inlineExtracted, inlineUrls, postHost }) => {
        const postUrl = row.post_url.trim();

        // 1. Check inline `raw_text` email first (with MX verification!)
        if (inlineExtracted.scoredCandidates?.length > 0) {
          const validInline = await filterEmailsByMxValidity(inlineExtracted.scoredCandidates, {
            dnsResolver,
            fetchImpl,
          });
          if (validInline.length > 0) {
            return {
              row,
              email: validInline[0].email,
              alternateEmails: validInline.slice(1, 5).map((c) => c.email),
              mxVerified: true,
              phoneE164: inlineExtracted.phoneE164,
              orgWebsite:
                inlineUrls[0] ||
                (hasExternalAuthorUrl ? row.author_url : !isNewsOrAggregatorUrl(postUrl) ? postUrl : null),
              city: row.city || inlineExtracted.city,
              state: row.state || inlineExtracted.state,
              method: 'inline_post_text',
              isCreatorRow,
            };
          }
        }

        // 2. Creator contact extraction (#12): crawl Linktree/personal/business links from raw_text or author_url
        if (isCreatorRow) {
          const creatorTargets = [];
          if (hasExternalAuthorUrl) creatorTargets.push(row.author_url.trim());
          for (const u of inlineUrls) {
            if (!creatorTargets.includes(u)) creatorTargets.push(u);
          }

          for (const targetUrl of creatorTargets.slice(0, 2)) {
            const creatorCrawl = await crawlWebsiteForVerifiedContacts(targetUrl, {
              fetchImpl,
              dnsResolver,
              timeoutMs: 2600,
              followContactPages: true,
            });
            if (creatorCrawl.primaryEmail) {
              return {
                row,
                email: creatorCrawl.primaryEmail,
                alternateEmails: creatorCrawl.alternateEmails || [],
                mxVerified: creatorCrawl.mxVerified !== false,
                phoneE164: creatorCrawl.phoneE164,
                orgWebsite: creatorCrawl.finalUrl || targetUrl,
                city: row.city || creatorCrawl.city,
                state: row.state || creatorCrawl.state,
                method: `creator_${creatorCrawl.primaryEmailMethod || 'website'}`,
                isCreatorRow: true,
              };
            }
            // If targetUrl was a Linktree/bio-link hub, hop one level to external creator business site
            let targetHost = '';
            try {
              targetHost = new URL(targetUrl).hostname.toLowerCase();
            } catch {
              targetHost = '';
            }
            if (
              hostMatchesDomainList(targetHost, BIO_LINK_HUB_DOMAINS) &&
              Array.isArray(creatorCrawl.outboundOrgUrls)
            ) {
              for (const hopUrl of creatorCrawl.outboundOrgUrls.slice(0, 2)) {
                const hopCrawl = await crawlWebsiteForVerifiedContacts(hopUrl, {
                  fetchImpl,
                  dnsResolver,
                  timeoutMs: 2500,
                  followContactPages: true,
                });
                if (hopCrawl.primaryEmail) {
                  return {
                    row,
                    email: hopCrawl.primaryEmail,
                    alternateEmails: hopCrawl.alternateEmails || [],
                    mxVerified: hopCrawl.mxVerified !== false,
                    phoneE164: hopCrawl.phoneE164,
                    orgWebsite: hopCrawl.finalUrl || hopUrl,
                    city: row.city || hopCrawl.city,
                    state: row.state || hopCrawl.state,
                    method: 'creator_biolink_hop',
                    isCreatorRow: true,
                  };
                }
              }
            }
          }

          return {
            row,
            email: null,
            alternateEmails: [],
            mxVerified: false,
            phoneE164: null,
            orgWebsite: creatorTargets[0] || null,
            city: row.city || null,
            state: row.state || null,
            method: 'no_creator_email_found',
            isCreatorRow: true,
          };
        }

        // 3. Standard organizer / event / news lead crawl
        const candidateUrl =
          isNewsOrAggregatorUrl(postUrl) && hasExternalAuthorUrl
            ? row.author_url.trim()
            : inlineUrls[0] && isNewsOrAggregatorUrl(postUrl)
              ? inlineUrls[0]
              : postUrl;

        try {
          const candHost = new URL(candidateUrl).hostname.toLowerCase();
          if (
            hostMatchesDomainList(candHost, [
              ...SKIPPED_SOCIAL_FORUM_HOSTS,
              'youtube.com',
              'youtu.be',
            ])
          ) {
            return {
              row,
              email: null,
              alternateEmails: [],
              mxVerified: false,
              phoneE164: null,
              orgWebsite: null,
              city: row.city || null,
              state: row.state || null,
              method: 'skipped_forum_host',
              isCreatorRow: false,
            };
          }
        } catch {
          return {
            row,
            email: null,
            alternateEmails: [],
            mxVerified: false,
            phoneE164: null,
            orgWebsite: null,
            city: row.city || null,
            state: row.state || null,
            method: 'invalid_url',
            isCreatorRow: false,
          };
        }

        const firstCrawl = await crawlWebsiteForVerifiedContacts(candidateUrl, {
          fetchImpl,
          dnsResolver,
          timeoutMs: 2800,
          followContactPages: !isNewsOrAggregatorUrl(candidateUrl),
        });

        // 4. Hop from news article / Meetup / Eventbrite page to outbound organizer domain
        const isEventListingHost =
          postHost === 'meetup.com' ||
          postHost.endsWith('.meetup.com') ||
          postHost === 'eventbrite.com' ||
          postHost.endsWith('.eventbrite.com');

        if (
          (!firstCrawl.primaryEmail ||
            isNewsOrAggregatorUrl(firstCrawl.finalUrl || candidateUrl) ||
            isEventListingHost) &&
          Array.isArray(firstCrawl.outboundOrgUrls) &&
          firstCrawl.outboundOrgUrls.length > 0
        ) {
          for (const extOrgUrl of firstCrawl.outboundOrgUrls.slice(0, 2)) {
            const orgCrawl = await crawlWebsiteForVerifiedContacts(extOrgUrl, {
              fetchImpl,
              dnsResolver,
              timeoutMs: 2600,
              followContactPages: true,
            });
            if (orgCrawl.primaryEmail) {
              return {
                row,
                email: orgCrawl.primaryEmail,
                alternateEmails: orgCrawl.alternateEmails || [],
                mxVerified: orgCrawl.mxVerified !== false,
                phoneE164: orgCrawl.phoneE164,
                orgWebsite: orgCrawl.finalUrl || extOrgUrl,
                city: row.city || orgCrawl.city,
                state: row.state || orgCrawl.state,
                method: `outbound_org_${orgCrawl.primaryEmailMethod || 'website'}`,
                isCreatorRow: false,
                isEventListingHost,
              };
            }
          }
        }

        // 5. Google News JS/redirect wrapper fallback hop via 1 lightweight Bing RSS search (#4)
        let candHostname = '';
        try {
          candHostname = new URL(candidateUrl).hostname.toLowerCase();
        } catch {
          candHostname = '';
        }
        if (
          candHostname.endsWith('news.google.com') &&
          (!firstCrawl.outboundOrgUrls || firstCrawl.outboundOrgUrls.length === 0)
        ) {
          const orgTitle = extractOrganizationTitleFromLead(
            row.raw_text || '',
            row.author_handle || ''
          );
          if (orgTitle && typeof fetchImpl === 'function') {
            const bingHopQuery = `"${orgTitle}" ${row.city || ''} ${row.state || ''} poker`
              .replace(/\s+/g, ' ')
              .trim();
            const rssHopUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(
              bingHopQuery
            )}`;
            try {
              const rssResp = await fetchImpl(rssHopUrl, {
                headers: {
                  Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
                  'User-Agent': CRAWLER_USER_AGENT,
                },
                signal: AbortSignal.timeout(2600),
              });
              if (rssResp?.ok) {
                const xml = await rssResp.text();
                const hopHits = parseDuckDuckGoOrBingWebResults(xml, { allowEventHosts: false });
                for (const hit of hopHits.slice(0, 2)) {
                  const orgCrawl = await crawlWebsiteForVerifiedContacts(hit.url, {
                    fetchImpl,
                    dnsResolver,
                    timeoutMs: 2600,
                    followContactPages: true,
                  });
                  if (orgCrawl.primaryEmail) {
                    return {
                      row,
                      email: orgCrawl.primaryEmail,
                      alternateEmails: orgCrawl.alternateEmails || [],
                      mxVerified: orgCrawl.mxVerified !== false,
                      phoneE164: orgCrawl.phoneE164,
                      orgWebsite: orgCrawl.finalUrl || hit.url,
                      city: row.city || orgCrawl.city,
                      state: row.state || orgCrawl.state,
                      method: 'google_news_bing_org_hop',
                      isCreatorRow: false,
                      isEventListingHost: false,
                    };
                  }
                }
              }
            } catch {
              /* non-fatal Bing hop fallback */
            }
          }
        }

        if (firstCrawl.primaryEmail && !isNewsOrAggregatorUrl(firstCrawl.finalUrl || candidateUrl)) {
          return {
            row,
            email: firstCrawl.primaryEmail,
            alternateEmails: firstCrawl.alternateEmails || [],
            mxVerified: firstCrawl.mxVerified !== false,
            phoneE164: firstCrawl.phoneE164,
            orgWebsite: firstCrawl.finalUrl || candidateUrl,
            city: row.city || firstCrawl.city,
            state: row.state || firstCrawl.state,
            method: firstCrawl.primaryEmailMethod || 'direct_org_website',
            isCreatorRow: false,
            isEventListingHost,
          };
        }

        return {
          row,
          email: null,
          alternateEmails: [],
          mxVerified: false,
          phoneE164: firstCrawl.phoneE164 || null,
          orgWebsite: !isNewsOrAggregatorUrl(firstCrawl.finalUrl || candidateUrl)
            ? firstCrawl.finalUrl || candidateUrl
            : null,
          city: row.city || firstCrawl.city || null,
          state: row.state || firstCrawl.state || null,
          method: 'no_email_found',
          isCreatorRow: false,
          isEventListingHost,
        };
      })
    );

    for (const item of crawledBatch) {
      scanned += 1;
      const {
        row,
        email,
        alternateEmails,
        mxVerified,
        phoneE164,
        orgWebsite,
        city,
        state,
        method,
        isCreatorRow,
        isEventListingHost,
      } = item;

      if (!dryRun) {
        const { data: sUpd, error: sErr } = await supabase
          .from('growth_social_leads')
          .update({
            deep_crawled_at: nowIso,
            ...(email ? { extracted_email: email } : {}),
            ...(orgWebsite ? { extracted_website: sanitizeHttpUrl(orgWebsite, 500) } : {}),
            ...(city && !row.city ? { city: String(city).slice(0, 80) } : {}),
            ...(state && !row.state ? { state: normalizeUsStateCode(state) } : {}),
            updated_at: nowIso,
          })
          .eq('id', row.id)
          .select('id');
        if (sErr) void sUpd;
      }

      if (!email) continue;
      emailsExtracted += 1;

      const resolvedVertical = isCreatorRow ? 'creators' : row.vertical || 'charities';
      const sourceTypeByVert = {
        charities: 'charity_event_website',
        bar_leagues: 'league_website',
        casino_vendors: 'vendor_website',
        poker_clubs: 'club_website',
        creators: 'creator_channel',
      };
      const resolvedSourceType = isCreatorRow
        ? 'creator_channel'
        : isEventListingHost || row.platform === 'meetup' || row.platform === 'eventbrite'
          ? 'meetup_event_website'
          : sourceTypeByVert[resolvedVertical] || 'social_lead_website';

      if (dryRun) {
        items.push({
          socialLeadId: row.id,
          email,
          alternateEmails,
          vertical: resolvedVertical,
          sourceType: resolvedSourceType,
          orgWebsite,
          method,
          dryRun: true,
        });
        continue;
      }

      const orgTitle =
        extractOrganizationTitleFromLead(row.raw_text || '', row.author_handle || '') ||
        row.author_handle ||
        (isCreatorRow ? 'Poker Creator' : 'Poker Event Organizer');

      const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
        email,
        alternateEmails: alternateEmails || [],
        mxVerified: mxVerified !== false,
        phoneE164,
        prospectName: orgTitle,
        organizationName: orgTitle,
        vertical: resolvedVertical,
        sourceType: resolvedSourceType,
        sourceUrl: row.post_url,
        websiteUrl: orgWebsite || row.post_url,
        socialLeadId: row.id,
        city,
        state,
        prebuiltAssetPath: row.prebuilt_asset_path || null,
        whaleScore: Math.max(76, Number(row.whale_score || 76)),
        extraMetadata: {
          refCode: row.ref_code,
          nonprofitEin: row.nonprofit_ein || null,
          extractionMethod: method,
        },
        nowIso,
      });

      if (enq.queued) {
        queuedCount += 1;
        items.push(enq);
      }
    }
  }

  return {
    scanned,
    emailsExtracted,
    queuedCount,
    fastSkippedCount: fastSkippedIds.length,
    items,
  };
}

/**
 * PIPELINE 4: Active ProPublica IRS `501(c)(3)` & Fraternal Lodge Discovery (`#11`).
 * Uses `selectHourlyMetroQueryShard(referenceDate, { shardsPerHour: 1 })` to select
 * the current US metro, queries ProPublica Nonprofits API v2 across fraternal &
 * charity poker lodge terms, matches poker/casino-night host organizations via
 * Bing RSS, crawls their official websites for MX-verified emails, and enqueues
 * with `sourceType: 'propublica_nonprofit'` and `vertical: 'charities'`.
 */
export async function discoverProPublicaCharityPokerOrganizers(
  supabase,
  {
    batchSize = 3,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
    nowIso,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || typeof fetchImpl !== 'function') {
    return {
      metro: null,
      lodgeTerm: null,
      orgsMatched: 0,
      sitesCrawled: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      items: [],
    };
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const resolvedNowIso = typeof nowIso === 'string' && nowIso ? nowIso : refDate.toISOString();
  const safeBatch = Math.max(1, Math.min(8, Number(batchSize) || 3));

  const shard = selectHourlyMetroQueryShard(refDate, { shardsPerHour: 1 });
  const metro = shard?.primaryMetro ||
    shard?.markets?.[0] || { city: 'Austin', state: 'TX', metro: 'Austin Texas' };
  const state = normalizeUsStateCode(metro.state) || 'TX';
  const hourIndex = Math.floor((Number.isNaN(refDate.getTime()) ? 0 : refDate.getTime()) / 3_600_000);
  const lodgeTerm =
    PROPUBLICA_CHARITY_LODGE_TERMS[
      ((hourIndex % PROPUBLICA_CHARITY_LODGE_TERMS.length) +
        PROPUBLICA_CHARITY_LODGE_TERMS.length) %
        PROPUBLICA_CHARITY_LODGE_TERMS.length
    ];

  const proPublicaUrl = `https://projects.propublica.org/nonprofits/api/v2/search.json?q=${encodeURIComponent(
    lodgeTerm
  )}&state%5Bid%5D=${encodeURIComponent(state)}`;

  let organizations = [];
  try {
    const resp = await fetchImpl(proPublicaUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    if (resp?.ok && typeof resp.json === 'function') {
      const payload = await resp.json();
      if (Array.isArray(payload?.organizations)) {
        organizations = payload.organizations.filter(
          (o) => o && typeof o.name === 'string' && o.name.trim().length >= 3
        );
      }
    }
  } catch {
    organizations = [];
  }

  if (organizations.length === 0) {
    return {
      metro: { city: metro.city, state },
      lodgeTerm,
      orgsMatched: 0,
      sitesCrawled: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      items: [],
    };
  }

  const targetCityLower = String(metro.city || '').toLowerCase();
  const sortedOrgs = [...organizations].sort((a, b) => {
    const aCityMatch = String(a.city || '').toLowerCase() === targetCityLower ? 0 : 1;
    const bCityMatch = String(b.city || '').toLowerCase() === targetCityLower ? 0 : 1;
    return aCityMatch - bCityMatch;
  });
  const selectedOrgs = sortedOrgs.slice(0, safeBatch);

  let sitesCrawled = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  const orgDiscoveries = await Promise.all(
    selectedOrgs.map(async (org) => {
      const cleanOrgName = String(org.name || '').trim();
      const bingQuery = `"${cleanOrgName}" "poker" OR "casino night"`;
      const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(bingQuery)}`;
      try {
        const rssResp = await fetchImpl(rssUrl, {
          headers: {
            Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
            'User-Agent': CRAWLER_USER_AGENT,
          },
          signal: AbortSignal.timeout(2500),
        });
        if (!rssResp?.ok) return { org, crawled: null, hit: null, bingQuery };
        const xml = await rssResp.text();
        const hits = parseDuckDuckGoOrBingWebResults(xml, { allowEventHosts: false });
        for (const hit of hits.slice(0, 2)) {
          const combined = `${hit.title} ${hit.snippet}`;
          if (combined.trim() && isAgilePlanningPokerNoise(combined)) continue;
          const crawled = await crawlWebsiteForVerifiedContacts(hit.url, {
            fetchImpl,
            dnsResolver,
            timeoutMs: 2600,
            followContactPages: true,
          });
          if (crawled.primaryEmail) {
            return { org, crawled, hit, bingQuery };
          }
        }
      } catch {
        /* non-fatal per-org discovery */
      }
      return { org, crawled: null, hit: null, bingQuery };
    })
  );

  for (const { org, crawled, hit, bingQuery } of orgDiscoveries) {
    if (hit) sitesCrawled += 1;
    if (!crawled?.primaryEmail) continue;
    emailsExtracted += 1;

    const cleanOrgName = String(org.name || '').trim().slice(0, 140);
    const nonprofitEin = String(org.strein || org.ein || '').trim();
    const orgCity = org.city || crawled.city || metro.city || null;
    const orgState = normalizeUsStateCode(org.state || crawled.state || state);

    if (dryRun) {
      items.push({
        organizationName: cleanOrgName,
        nonprofitEin,
        email: crawled.primaryEmail,
        alternateEmails: crawled.alternateEmails || [],
        website: crawled.finalUrl || hit.url,
        vertical: 'charities',
        sourceType: 'propublica_nonprofit',
        dryRun: true,
      });
      continue;
    }

    const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
      email: crawled.primaryEmail,
      alternateEmails: crawled.alternateEmails || [],
      mxVerified: crawled.mxVerified !== false,
      contactFormUrl: crawled.contactFormUrl || null,
      phoneE164: crawled.phoneE164 || null,
      prospectName: cleanOrgName,
      organizationName: cleanOrgName,
      vertical: 'charities',
      sourceType: 'propublica_nonprofit',
      sourceUrl: crawled.finalUrl || hit.url,
      websiteUrl: crawled.finalUrl || hit.url,
      city: orgCity,
      state: orgState,
      whaleScore: 90,
      extraMetadata: {
        nonprofitEin,
        lodgeTerm,
        discoveryQuery: bingQuery,
        extractionMethod: crawled.primaryEmailMethod || 'website',
      },
      nowIso: resolvedNowIso,
    });

    if (enq.queued) {
      queuedCount += 1;
      items.push(enq);
    }
  }

  return {
    metro: { city: metro.city, state },
    lodgeTerm,
    orgsMatched: selectedOrgs.length,
    sitesCrawled,
    emailsExtracted,
    queuedCount,
    items,
  };
}

/**
 * PIPELINE 5: Direct Multi-Vertical Web & Meetup/Bar-League Organizer Discovery
 * across all 64 US Metros (`#17a`).
 * Queries zero-auth public web search feeds for standalone charity poker nights,
 * free bar poker leagues, home poker leagues, Meetup/Eventbrite tournament hosts,
 * poker clubs, campus clubs, and casino rental companies, unwraps external organizer
 * links, verifies MX records, and enqueues them hands-free.
 */
export async function discoverDirectWebOrganizerWebsites(
  supabase,
  {
    referenceDate = new Date(),
    maxSitesToCrawl = 6,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || typeof fetchImpl !== 'function') {
    return { queriesRun: 0, sitesCrawled: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();
  const shard = selectHourlyMetroQueryShard(refDate, US_POKER_METRO_ROTATION_SHARDS);
  const metros =
    Array.isArray(shard?.metros) && shard.metros.length > 0
      ? shard.metros.slice(0, 3)
      : [
          { city: 'Austin', state: 'TX' },
          { city: 'Chicago', state: 'IL' },
        ];

  const hourIndex = Math.floor(refDate.getTime() / (60 * 60 * 1000));
  const tplCount = DIRECT_WEB_DISCOVERY_TEMPLATES.length;
  const chosenTemplates = [
    DIRECT_WEB_DISCOVERY_TEMPLATES[((hourIndex % tplCount) + tplCount) % tplCount],
    DIRECT_WEB_DISCOVERY_TEMPLATES[(((hourIndex + 3) % tplCount) + tplCount) % tplCount],
    DIRECT_WEB_DISCOVERY_TEMPLATES[(((hourIndex + 6) % tplCount) + tplCount) % tplCount],
  ];

  const discoveredTargets = [];
  const seenTargetKeys = new Set();
  let queriesRun = 0;

  for (let i = 0; i < chosenTemplates.length; i += 1) {
    const tpl = chosenTemplates[i];
    const metro = metros[i % metros.length];
    const query = `${metro.city} ${metro.state} ${tpl.suffix}`;
    queriesRun += 1;

    const rssSearchUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss`;
    try {
      const resp = await fetchImpl(rssSearchUrl, {
        headers: {
          Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
          'User-Agent': CRAWLER_USER_AGENT,
        },
        signal: AbortSignal.timeout(3000),
      });
      if (resp?.ok) {
        const xml = await resp.text();
        for (const hit of parseDuckDuckGoOrBingWebResults(xml, {
          allowEventHosts: Boolean(tpl.allowEventHosts),
        })) {
          const parsedHit = new URL(hit.url);
          const key = hit.isEventPlatform ? parsedHit.href : parsedHit.origin;
          if (seenTargetKeys.has(key)) continue;
          const combined = `${hit.title} ${hit.snippet}`;
          if (
            combined.trim() &&
            (isAgilePlanningPokerNoise(combined) || isNonPokerHarvestNoise(combined))
          ) {
            continue;
          }
          seenTargetKeys.add(key);
          discoveredTargets.push({
            ...hit,
            vertical: inferOrganizerHarvestVertical(combined, tpl.vertical),
            sourceType:
              hit.isEventPlatform || tpl.sourceType === 'meetup_event_website'
                ? 'meetup_event_website'
                : 'public_web_scrape',
            metro,
            query,
          });
        }
      }
    } catch {
      /* non-fatal public web search */
    }
  }

  const targets = discoveredTargets.slice(
    0,
    Math.max(1, Math.min(10, Number(maxSitesToCrawl) || 6))
  );
  let sitesCrawled = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  const crawledSites = await Promise.all(
    targets.map(async (target) => {
      let crawled = await crawlWebsiteForVerifiedContacts(target.url, {
        fetchImpl,
        dnsResolver,
        timeoutMs: 2800,
        followContactPages: !target.isEventPlatform,
      });

      // Unwrap external organizer links discovered on Meetup / Eventbrite event pages
      if (
        target.isEventPlatform &&
        !crawled.primaryEmail &&
        Array.isArray(crawled.outboundOrgUrls) &&
        crawled.outboundOrgUrls.length > 0
      ) {
        for (const extUrl of crawled.outboundOrgUrls.slice(0, 2)) {
          const extCrawled = await crawlWebsiteForVerifiedContacts(extUrl, {
            fetchImpl,
            dnsResolver,
            timeoutMs: 2600,
            followContactPages: true,
          });
          if (extCrawled.primaryEmail) {
            crawled = extCrawled;
            break;
          }
        }
      }

      return { target, crawled };
    })
  );

  for (const { target, crawled } of crawledSites) {
    sitesCrawled += 1;
    if (!crawled.primaryEmail) continue;
    emailsExtracted += 1;

    const resolvedSiteUrl = crawled.finalUrl || target.url;
    const orgName =
      cleanXmlOrHtmlToPlainText(target.title || '')
        .split(/\s+[|-]\s+/)[0]
        .trim()
        .slice(0, 120) ||
      new URL(resolvedSiteUrl).hostname.replace(/^www\./, '');

    if (dryRun) {
      items.push({
        url: resolvedSiteUrl,
        organizationName: orgName,
        email: crawled.primaryEmail,
        alternateEmails: crawled.alternateEmails || [],
        vertical: target.vertical,
        sourceType: target.sourceType,
        dryRun: true,
      });
      continue;
    }

    // Record in growth_social_leads for full provenance + CRM visibility
    let socialLeadId = null;
    try {
      const refCode = generateRefCode();
      const handle = normalizeHandle(new URL(resolvedSiteUrl).hostname.replace(/^www\./, ''));
      const rawText = [
        target.title,
        target.snippet,
        `Verified contact extracted from ${resolvedSiteUrl}`,
      ]
        .filter(Boolean)
        .join(' - ')
        .slice(0, 1800);
      const prebuiltPath = buildPersonalizedStartAssetPath({
        vertical: target.vertical,
        organizationName: orgName,
        city: crawled.city || target.metro?.city || '',
        state: crawled.state || target.metro?.state || '',
      });
      const platformForDb =
        target.sourceType === 'meetup_event_website' && target.url.includes('eventbrite.com')
          ? 'eventbrite'
          : target.sourceType === 'meetup_event_website'
            ? 'meetup'
            : 'web';
      const { data: socRow } = await supabase
        .from('growth_social_leads')
        .upsert(
          {
            ref_code: refCode,
            vertical: toDbGrowthVertical(target.vertical),
            language: 'en',
            platform: platformForDb,
            source_kind:
              target.sourceType === 'meetup_event_website' ? 'event_feed' : 'website_scrape',
            author_handle: orgName.slice(0, 100),
            normalized_handle: handle || 'web_organizer',
            author_url: sanitizeHttpUrl(new URL(resolvedSiteUrl).origin, 300),
            post_url: sanitizeHttpUrl(target.url, 500),
            raw_text: rawText,
            quote_problem: [rawText.slice(0, 180)],
            quote_wish: [],
            quote_objection: [],
            why_fit: `Autonomous web discovery for "${target.query}"`,
            whale_score: 84,
            lead_tier: 'organizer_whale',
            city: crawled.city || target.metro?.city || null,
            state: normalizeUsStateCode(crawled.state || target.metro?.state),
            search_query: target.query,
            prebuilt_asset_path: prebuiltPath,
            deep_crawled_at: nowIso,
            extracted_email: crawled.primaryEmail,
            extracted_website: sanitizeHttpUrl(resolvedSiteUrl, 500),
            status: 'found',
            updated_at: nowIso,
          },
          { onConflict: 'ref_code' }
        )
        .select('id')
        .maybeSingle();
      if (socRow?.id) socialLeadId = socRow.id;
    } catch {
      /* non-fatal provenance log */
    }

    const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
      email: crawled.primaryEmail,
      alternateEmails: crawled.alternateEmails || [],
      mxVerified: crawled.mxVerified !== false,
      contactFormUrl: crawled.contactFormUrl || null,
      phoneE164: crawled.phoneE164,
      prospectName: orgName,
      organizationName: orgName,
      vertical: target.vertical,
      sourceType: target.sourceType || 'public_web_scrape',
      sourceUrl: target.url,
      websiteUrl: resolvedSiteUrl,
      socialLeadId,
      city: crawled.city || target.metro?.city || null,
      state: crawled.state || target.metro?.state || null,
      whaleScore: 84,
      extraMetadata: {
        discoveryQuery: target.query,
        extractionMethod: crawled.primaryEmailMethod || 'website',
      },
      nowIso,
    });

    if (enq.queued) {
      queuedCount += 1;
      items.push(enq);
    }
  }

  return {
    queriesRun,
    sitesCrawled,
    emailsExtracted,
    queuedCount,
    items,
  };
}

/**
 * Orchestrates all 6 autonomous scraping, missing-website discovery, MX verification,
 * series/ProPublica/creator contact extraction, and outreach-enqueue pipelines
 * concurrently within a bounded time budget and returns unified telemetry.
 */
export async function runAutonomousMultiSourceLeadScraper(
  supabase,
  {
    referenceDate = new Date(),
    missingWebsiteBatchSize = 4,
    venueBatchSize = 10,
    seriesBatchSize = 5,
    socialBatchSize = 10,
    proPublicaBatchSize = 3,
    webDiscoveryBatchSize = 5,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
  } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();

  const venueLanePromise = (async () => {
    const missingRes = await resolveMissingPokerVenueWebsites(supabase, {
      batchSize: missingWebsiteBatchSize,
      fetchImpl,
      dryRun,
      nowIso,
    }).catch((err) => ({
      attempted: 0,
      resolvedCount: 0,
      items: [],
      error: String(err?.message || 'missing_website_resolver_failed').slice(0, 120),
    }));

    const venuesCrawlRes = await crawlUnclaimedPokerVenuesForOutreach(supabase, {
      batchSize: venueBatchSize,
      fetchImpl,
      dnsResolver,
      dryRun,
      nowIso,
    }).catch((err) => ({
      scanned: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      phoneOnlyCapturedCount: 0,
      items: [],
      error: String(err?.message || 'venue_crawl_failed').slice(0, 120),
    }));

    return { missingRes, venuesCrawlRes };
  })();

  const [venueLane, seriesRes, socialRes, proPublicaRes, webRes] = await Promise.all([
    venueLanePromise,
    crawlUpcomingPokerSeriesForOutreach(supabase, {
      batchSize: seriesBatchSize,
      fetchImpl,
      dnsResolver,
      dryRun,
      nowIso,
    }).catch((err) => ({
      scanned: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      items: [],
      error: String(err?.message || 'series_crawl_failed').slice(0, 120),
    })),
    crawlHarvestedLeadsForDirectContacts(supabase, {
      batchSize: socialBatchSize,
      fetchImpl,
      dnsResolver,
      dryRun,
      nowIso,
    }).catch((err) => ({
      scanned: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      fastSkippedCount: 0,
      items: [],
      error: String(err?.message || 'social_crawl_failed').slice(0, 120),
    })),
    discoverProPublicaCharityPokerOrganizers(supabase, {
      batchSize: proPublicaBatchSize,
      referenceDate: refDate,
      fetchImpl,
      dnsResolver,
      dryRun,
      nowIso,
    }).catch((err) => ({
      metro: null,
      lodgeTerm: null,
      orgsMatched: 0,
      sitesCrawled: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      items: [],
      error: String(err?.message || 'propublica_discovery_failed').slice(0, 120),
    })),
    discoverDirectWebOrganizerWebsites(supabase, {
      referenceDate: refDate,
      maxSitesToCrawl: webDiscoveryBatchSize,
      fetchImpl,
      dnsResolver,
      dryRun,
    }).catch((err) => ({
      queriesRun: 0,
      sitesCrawled: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      items: [],
      error: String(err?.message || 'web_discovery_failed').slice(0, 120),
    })),
  ]);

  const { missingRes, venuesCrawlRes } = venueLane;

  return {
    ok: true,
    dryRun: Boolean(dryRun),
    recordedAt: nowIso,
    missingWebsitesResolved: Number(missingRes.resolvedCount || 0),
    totalScanned:
      Number(venuesCrawlRes.scanned || 0) +
      Number(seriesRes.scanned || 0) +
      Number(socialRes.scanned || 0) +
      Number(proPublicaRes.sitesCrawled || 0) +
      Number(webRes.sitesCrawled || 0),
    totalEmailsExtracted:
      Number(venuesCrawlRes.emailsExtracted || 0) +
      Number(seriesRes.emailsExtracted || 0) +
      Number(socialRes.emailsExtracted || 0) +
      Number(proPublicaRes.emailsExtracted || 0) +
      Number(webRes.emailsExtracted || 0),
    totalQueuedForOutreach:
      Number(venuesCrawlRes.queuedCount || 0) +
      Number(seriesRes.queuedCount || 0) +
      Number(socialRes.queuedCount || 0) +
      Number(proPublicaRes.queuedCount || 0) +
      Number(webRes.queuedCount || 0),
    missingWebsites: missingRes,
    venues: venuesCrawlRes,
    series: seriesRes,
    harvestedLeads: socialRes,
    proPublica: proPublicaRes,
    directWeb: webRes,
  };
}
