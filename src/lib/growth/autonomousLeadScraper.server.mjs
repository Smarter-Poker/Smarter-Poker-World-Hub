/**
 * 100% Autonomous Live Poker Lead Scraper, Deep Website Contact Extractor &
 * Outreach Queue Producer (`autonomousLeadScraper.server.mjs`)
 * ============================================================================
 * Zero-human-intervention discovery & contact-enrichment engine:
 *   1. SSRF-hardened public HTML crawler (`fetchPublicOrgWebsiteSafe`)
 *   2. Multi-format decision-maker contact extractor (`extractContactsFromOrgHtml`):
 *      - `mailto:` links
 *      - Cloudflare `data-cfemail` & `/cdn-cgi/l/email-protection#<hex>` XOR deobfuscation
 *      - JSON-LD `Schema.org` `email`, `ContactPoint.email`, `telephone`, `address`
 *      - De-obfuscated HTML entity & visible body emails + US E.164 phone numbers
 *      - Automatic same-host `/contact`, `/about`, `/poker`, `/events` subpage follow
 *      - Strict rejection of newsroom/reporter domains, platform/WAF noise, images, & traps
 *   3. Three live autonomous pipelines running every hour:
 *      - `crawlUnclaimedPokerVenuesForOutreach`: crawls the 505+ active unclaimed
 *        `poker_venues` websites, backfills `poker_venues.email`, creates B2B
 *        `growth_captured_leads`, and enqueues 1-click Club JAQK 24/7 Demo outreach.
 *      - `crawlHarvestedLeadsForDirectContacts`: follows harvested charity galas,
 *        bar poker leagues, home-game clubs, college clubs, casino-night vendors, and
 *        news-cited organizer websites to extract direct organizer emails, pre-builds
 *        their live Smarter.Poker listing, and enqueues automated outreach.
 *      - `discoverDirectWebOrganizerWebsites`: executes rotating 64-metro public web
 *        discovery queries for standalone charity poker nights, bar poker leagues,
 *        private poker clubs, home-game leagues, and casino-night rental websites,
 *        scrapes their contacts directly, and enqueues them hands-free.
 *
 * NOTE: Pure discovery & database enqueue module. Actual Resend dispatch executes
 * inside `growthEventLifecycle.server.mjs` (registered in `SENDERS.leads`).
 */

import { createHash, randomBytes } from 'node:crypto';
import {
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
 * Newsrooms, social networks, search engines, and website builders:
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

const BLOCKED_EMAIL_DOMAINS = new Set([
  ...NEWS_AND_AGGREGATOR_DOMAINS,
  'eventbrite.com',
  'evbqa.com',
  'meetup.com',
  'wixpress.com',
  'wix.com',
  'squarespace.com',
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
  'email.com',
  'yoursite.com',
  'company.com',
  'smarter.poker',
  'bekavactrading.com',
  'clubjaqk.com',
  'resend.dev',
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

const BLOCKED_EMAIL_LOCAL_PREFIX_RE =
  /^(?:no[-_.]?reply|donotreply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce[s]?|abuse|dmca|privacy|legal|copyright|compliance|security|fraud|phishing|spam|webmaster|hostmaster|root|sysadmin|devops|noreply[-_.]|editor[s]?(?:$|[-_.])|editorial(?:$|[-_.])|newsroom(?:$|[-_.])|newstips(?:$|[-_.])|tips(?:$|[-_.])|letters(?:$|[-_.])|corrections(?:$|[-_.])|advertising(?:$|[-_.])|adops(?:$|[-_.])|classifieds(?:$|[-_.])|subscriptions?(?:$|[-_.])|circulation(?:$|[-_.])|obituaries(?:$|[-_.])|reporter(?:$|[-_.])|journalist(?:$|[-_.])|pressrelease(?:$|[-_.])|syndication(?:$|[-_.]))/i;

const NEWSPAPER_PUBLISHER_DOMAIN_RE =
  /(?:dailypress|dailynews|herald|tribune|gazette|chronicle|inquirer|reviewjournal|post-gazette|newstimes|newspaper|pressdemocrat|mercurynews|bostonherald|nydailynews|detroitnews|dallasnews|houstonchronicle|sfchronicle|azcentral|oregonlive)/i;

const ASSET_EXTENSION_RE =
  /\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif|css|less|scss|m?js|ts|tsx|jsx|json|xml|woff2?|ttf|eot|otf|mp4|webm|mp3|wav|pdf|zip)$/i;

const HIGH_VALUE_ROLE_PREFIXES = Object.freeze([
  'poker',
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

const CONTACT_SUBPAGE_PATH_RE =
  /(?:\/|^)(?:contact(?:[-_]us)?|about(?:[-_]us)?|poker(?:[-_]room)?|tournaments?|events?|book(?:ing)?|host|charit(?:y|ies)|rentals?|locations?|connect)(?:\/|\.html?|$)/i;

const DIRECT_WEB_DISCOVERY_TEMPLATES = Object.freeze([
  { vertical: 'charities', suffix: '"charity poker" tournament register contact' },
  { vertical: 'bar_leagues', suffix: '"bar poker league" OR "pub poker" schedule contact' },
  { vertical: 'poker_clubs', suffix: '"poker club" OR "social card club" membership cash games' },
  { vertical: 'casino_vendors', suffix: '"casino night" "poker tables" party rentals quote' },
  { vertical: 'home_games', suffix: '"poker league" standings home game blind timer' },
  { vertical: 'college_corporate', suffix: '"poker club" university student organization tournament' },
]);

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
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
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
    .split('.')
    .filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const secondLast = parts[parts.length - 2];
  if (['co', 'com', 'org', 'net', 'edu', 'gov'].includes(secondLast) && parts[parts.length - 1].length === 2) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

/**
 * Strictly validates whether a scraped email is a genuine, contactable business
 * or organizer email (never an image filename, noreply address, news reporter,
 * website builder, or synthetic/internal contact).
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
  // Reject random tracking hashes / telemetry DSN local parts
  if (/^[0-9a-f]{24,}$/.test(local) || /^\d{7,}$/.test(local)) return false;

  if (BLOCKED_EMAIL_DOMAINS.has(domain) || NEWSPAPER_PUBLISHER_DOMAIN_RE.test(domain)) {
    // Allow personal yahoo ONLY if explicitly inside a `mailto:` or `data-cfemail` on the org's own website
    const isPersonalOnOrgPage =
      PERSONAL_MAILBOX_DOMAINS.has(domain) &&
      (sourceMethod === 'mailto' || sourceMethod === 'cfemail' || sourceMethod === 'jsonld') &&
      pageHost &&
      !hostMatchesDomainList(pageHost, NEWS_AND_AGGREGATOR_DOMAINS);
    if (!isPersonalOnOrgPage) return false;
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
 *
 * On 2026-12-30 cold email reached a PR agency (`golin.com`, published in a
 * casino's JSON-LD), an ad agency (`ldww.co`) and a site builder's placeholder
 * (`info@website.com`), because any address found on a page was accepted. A
 * list of bad domains cannot close that. The address must match the business:
 *  - it is on the business's own website domain, or
 *  - it is a consumer mailbox the business links as its own contact, or
 *  - it is a linked role mailbox on a second domain that carries its brand.
 * An address with no known website or no known origin is never attributable.
 */
export function isAttributableOutreachEmail(
  rawEmail,
  { websiteUrl = '', organizationName = '', sourceMethod = '' } = {}
) {
  const [local, domain] = String(rawEmail || '').trim().toLowerCase().split('@');
  if (!local || !domain) return false;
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

function scoreCandidateEmail(email, { pageHost = '', sourceMethod = 'body' } = {}) {
  const [local, domain] = email.split('@');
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

  const normalizedLocal = local.replace(/[^a-z]/g, '');
  if (HIGH_VALUE_ROLE_PREFIXES.some((prefix) => local === prefix || local.startsWith(`${prefix}.`) || local.startsWith(`${prefix}_`) || normalizedLocal === prefix)) {
    score += 24;
  } else if (GENERAL_CONTACT_PREFIXES.some((prefix) => local === prefix || local.startsWith(`${prefix}.`) || normalizedLocal === prefix)) {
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

/**
 * Extracts ranked verified outreach emails, US E.164 phone number, city/state,
 * and internal `/contact` or `/poker` subpage URLs from an organization HTML page.
 */
export function extractContactsFromOrgHtml(rawHtml, pageUrl = '') {
  const html = String(rawHtml || '').slice(0, 300_000);
  if (!html) {
    return { emails: [], primaryEmail: null, phoneE164: null, city: null, state: null, contactSubpages: [], outboundOrgUrls: [] };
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

  // 3. JSON-LD Schema.org email / telephone / address
  let jsonLdPhone = null;
  let jsonLdCity = null;
  let jsonLdState = null;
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
  }

  // 4. Visible plain text emails (including light `[at]` / `(at)` deobfuscation) & phones
  const strippedText = decodeBasicHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\b([a-z0-9._%+-]{1,48})\s*(?:\[at\]|\(at\))\s*([a-z0-9.-]{2,80})\s*(?:\[dot\]|\(dot\)|\.)\s*([a-z]{2,10})\b/gi, '$1@$2.$3')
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
    const usPhoneMatch = /(?:\+1[\s.-]?)?\(?\b([2-9]\d{2})\)?[\s.-](\d{3})[\s.-](\d{4})\b/.exec(strippedText);
    if (usPhoneMatch && usPhoneMatch[1] !== '555') {
      phoneE164 = normalizePhoneE164(`${usPhoneMatch[1]}${usPhoneMatch[2]}${usPhoneMatch[3]}`);
    }
  }

  // Geo fallback
  const geo = extractGeoFromPokerText(strippedText.slice(0, 4000));
  const city = jsonLdCity || geo?.city || null;
  const state = jsonLdState || geo?.state || null;

  // 5. Discover same-host `/contact`, `/about`, `/poker` subpages AND external organizer links
  const contactSubpages = [];
  const outboundOrgUrls = [];
  const seenSub = new Set();
  const seenExt = new Set();
  const linkRe = /<a\b[^>]*?\bhref\s*=\s*["']([^"'#\s]{2,400})["']/gi;
  let linkCount = 0;
  while ((m = linkRe.exec(html)) !== null && linkCount < 160) {
    linkCount += 1;
    const rawHref = decodeBasicHtmlEntities(m[1]).trim();
    if (!rawHref || /^(?:mailto:|tel:|javascript:|data:)/i.test(rawHref)) continue;
    let resolved;
    try {
      resolved = parsedPage ? new URL(rawHref, parsedPage.href) : new URL(rawHref);
    } catch {
      continue;
    }
    if (!isSafePublicCrawlUrl(resolved.href)) continue;
    if (ASSET_EXTENSION_RE.test(resolved.pathname)) continue;

    const targetHost = resolved.hostname.toLowerCase();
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
      !BLOCKED_EMAIL_DOMAINS.has(registrableDomainApprox(targetHost)) &&
      !seenExt.has(resolved.origin) &&
      outboundOrgUrls.length < 4
    ) {
      seenExt.add(resolved.origin);
      outboundOrgUrls.push(resolved.href);
    }
  }

  const ranked = [...candidateScores.values()].sort((a, b) => b.score - a.score);
  return {
    emails: ranked.map((r) => r.email),
    primaryEmail: ranked[0]?.email || null,
    primaryEmailMethod: ranked[0]?.sourceMethod || null,
    phoneE164: phoneE164 && !isSyntheticOrInternalLeadContact({ phoneE164 }) ? phoneE164 : null,
    city,
    state,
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

/**
 * Crawls an organization website (homepage + up to 2 `/contact` or `/poker`
 * subpages when needed) and returns the highest-confidence verified contact.
 */
export async function crawlWebsiteForVerifiedContacts(
  rawUrl,
  { fetchImpl = globalThis.fetch, timeoutMs = 3000, followContactPages = true } = {}
) {
  const home = await fetchPublicOrgWebsiteSafe(rawUrl, { fetchImpl, timeoutMs });
  if (!home.ok || !home.html) {
    return {
      ok: false,
      finalUrl: home.finalUrl || rawUrl,
      primaryEmail: null,
      emails: [],
      phoneE164: null,
      city: null,
      state: null,
      outboundOrgUrls: [],
      error: home.error || 'homepage_unreachable',
    };
  }

  const firstPass = extractContactsFromOrgHtml(home.html, home.finalUrl || rawUrl);
  if (firstPass.primaryEmail || !followContactPages) {
    return {
      ok: true,
      finalUrl: home.finalUrl || rawUrl,
      ...firstPass,
      error: null,
    };
  }

  // Fallback: probe discovered `/contact` / `/about` / `/poker` links (or `/contact` on root)
  const subTargets = [...firstPass.contactSubpages];
  if (subTargets.length === 0 && home.finalUrl && !isNewsOrAggregatorUrl(home.finalUrl)) {
    try {
      const u = new URL(home.finalUrl);
      subTargets.push(new URL('/contact', u.origin).href);
    } catch {
      /* ignore */
    }
  }

  let mergedEmails = [...firstPass.emails];
  let primaryEmail = firstPass.primaryEmail;
  let primaryEmailMethod = firstPass.primaryEmailMethod;
  let phoneE164 = firstPass.phoneE164;
  let city = firstPass.city;
  let state = firstPass.state;

  for (const subUrl of subTargets.slice(0, 2)) {
    const subRes = await fetchPublicOrgWebsiteSafe(subUrl, { fetchImpl, timeoutMs: 2600 });
    if (!subRes.ok || !subRes.html) continue;
    const subExtracted = extractContactsFromOrgHtml(subRes.html, subRes.finalUrl || subUrl);
    if (subExtracted.primaryEmail && !primaryEmail) {
      primaryEmail = subExtracted.primaryEmail;
      primaryEmailMethod = subExtracted.primaryEmailMethod;
    }
    for (const em of subExtracted.emails) {
      if (!mergedEmails.includes(em)) mergedEmails.push(em);
    }
    if (!phoneE164 && subExtracted.phoneE164) phoneE164 = subExtracted.phoneE164;
    if (!city && subExtracted.city) city = subExtracted.city;
    if (!state && subExtracted.state) state = subExtracted.state;
    if (primaryEmail) break;
  }

  return {
    ok: true,
    finalUrl: home.finalUrl || rawUrl,
    emails: mergedEmails,
    primaryEmail,
    primaryEmailMethod,
    phoneE164,
    city,
    state,
    contactSubpages: firstPass.contactSubpages,
    outboundOrgUrls: firstPass.outboundOrgUrls,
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
  const startPath = buildPersonalizedStartAssetPath(dbVert, {
    organizationName,
    city,
    state,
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
 * `email:<lowercase_email>`).
 */
export async function upsertScrapedLeadAndEnqueueOutreach(
  supabase,
  {
    email,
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
  const dbRoleType = toDbGrowthRoleType(roleByVertical[dbVertical] || 'host');
  const cleanOrg = String(organizationName || prospectName || 'Poker Organizer').trim().slice(0, 140);
  const cleanName = String(prospectName || cleanOrg).trim().slice(0, 120);
  const cleanCity = city ? String(city).trim().slice(0, 80) : null;
  const cleanState = normalizeUsStateCode(state);
  const contactKey = `email:${cleanEmail}`;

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
          utm_campaign: sourceType,
          tool_config: {
            autoScraped: true,
            autoSourceType: sourceType,
            sourceUrl: sourceUrl || websiteUrl || null,
            websiteUrl: websiteUrl || null,
            ...(venueId ? { matchedVenueId: String(venueId), matchedVenueName: cleanOrg } : {}),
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
  const normalizedVenueId =
    venueId !== null &&
    venueId !== undefined &&
    venueId !== '' &&
    Number.isFinite(Number(venueId)) &&
    Number(venueId) > 0
      ? Math.trunc(Number(venueId))
      : null;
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
        source_type: sourceType,
        source_url: sanitizeHttpUrl(sourceUrl || websiteUrl || '', 500),
        website_url: sanitizeHttpUrl(websiteUrl || sourceUrl || '', 500),
        venue_id: normalizedVenueId,
        social_lead_id: socialLeadId || null,
        captured_lead_id: capturedLeadId,
        city: cleanCity,
        state: cleanState,
        prebuilt_asset_url: prebuiltAssetUrl,
        demo_url: demoUrl,
        outreach_status: 'queued',
        touch_count: 0,
        metadata: {
          tableCode,
          venueSlug: venueSlug || null,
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
    vertical: dbVertical,
    organizationName: cleanOrg,
  };
}

/**
 * PIPELINE 1: Autonomous Website Crawler for the 505+ Unclaimed Active `poker_venues`.
 * Rotates automatically via `last_outreach_crawled_at ASC NULLS FIRST`, extracts
 * verified cardroom/poker-desk emails from each venue's live website, backfills
 * `poker_venues.email`, and enqueues 1-click Club JAQK 24/7 Demo outreach.
 */
export async function crawlUnclaimedPokerVenuesForOutreach(
  supabase,
  { batchSize = 10, fetchImpl = globalThis.fetch, dryRun = false, nowIso = new Date().toISOString() } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  const safeBatch = Math.max(1, Math.min(25, Number(batchSize) || 10));
  const { data: venues, error } = await supabase
    .from('poker_venues')
    .select(
      'id, name, slug, city, state, website, email, phone, venue_type, poker_tables, commander_enabled, is_claimed, is_suppressed, last_outreach_crawled_at, outreach_email_source'
    )
    .eq('is_active', true)
    .eq('commander_enabled', false)
    .eq('is_claimed', false)
    .not('website', 'is', null)
    .neq('id', 1996)
    .order('last_outreach_crawled_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(safeBatch * 2);

  if (error || !Array.isArray(venues)) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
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
    .slice(0, safeBatch);

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  // Process in parallel chunks of 5 to keep total wall time under 6 seconds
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

        const crawled = existingEmail
          ? {
              ok: true,
              finalUrl: rawSite,
              primaryEmail: existingEmail,
              primaryEmailMethod: savedMethod || 'mailto',
              phoneE164: normalizePhoneE164(venue.phone || ''),
            }
          : await crawlWebsiteForVerifiedContacts(rawSite, {
              fetchImpl,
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
        };
        const { data: vUpd, error: vErr } = await supabase
          .from('poker_venues')
          .update(venuePatch)
          .eq('id', venue.id)
          .select('id');
        if (vErr) void vUpd;
      }

      if (!foundEmail) continue;
      emailsExtracted += 1;

      if (dryRun) {
        items.push({
          venueId: venue.id,
          name: venue.name,
          email: foundEmail,
          website: crawled.finalUrl || rawSite,
          dryRun: true,
        });
        continue;
      }

      const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
        email: foundEmail,
        phoneE164: foundPhone,
        prospectName: `${venue.name} Poker Room`,
        organizationName: venue.name,
        vertical: 'poker_clubs',
        sourceType: 'poker_venue_website',
        sourceUrl: crawled.finalUrl || rawSite,
        websiteUrl: crawled.finalUrl || rawSite,
        venueId: venue.id,
        venueSlug: venue.slug || null,
        city: venue.city || crawled.city || null,
        state: venue.state || crawled.state || null,
        whaleScore: Math.min(96, 82 + Math.min(14, Number(venue.poker_tables || 0))),
        extraMetadata: {
          venueType: venue.venue_type || 'poker_room',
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

  return { scanned, emailsExtracted, queuedCount, items };
}

/**
 * PIPELINE 2: Deep Website Contact Extractor for Harvested `growth_social_leads`
 * (Charity Poker Galas, Bar Poker Leagues, Home-Game Listings, Campus Clubs,
 * Casino-Night Rental Vendors & Creator Communities).
 * When a harvested URL is a news article, automatically hops to the external
 * charity/league/club website cited in the article to extract their direct email!
 */
export async function crawlHarvestedLeadsForDirectContacts(
  supabase,
  { batchSize = 10, fetchImpl = globalThis.fetch, dryRun = false, nowIso = new Date().toISOString() } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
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
    .limit(safeBatch * 2);

  if (error || !Array.isArray(socialRows)) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  // Prioritize organizer verticals and rows with external web/event/news URLs
  const eligibleRows = socialRows
    .filter((r) => r?.id && typeof r.post_url === 'string' && /^https?:\/\//i.test(r.post_url))
    .slice(0, safeBatch);

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  for (let offset = 0; offset < eligibleRows.length; offset += 5) {
    const chunk = eligibleRows.slice(offset, offset + 5);
    const crawledBatch = await Promise.all(
      chunk.map(async (row) => {
        const postUrl = row.post_url.trim();
        // Skip pure Reddit/App Store/YouTube thread URLs unless author_url points to an external domain
        const candidateUrl =
          isNewsOrAggregatorUrl(postUrl) &&
          row.author_url &&
          !isNewsOrAggregatorUrl(row.author_url) &&
          isSafePublicCrawlUrl(row.author_url)
            ? row.author_url
            : postUrl;

        // First check if raw_text itself already contains a valid organizer email!
        const inlineFromText = extractContactsFromOrgHtml(row.raw_text || '', '');
        if (inlineFromText.primaryEmail) {
          return {
            row,
            email: inlineFromText.primaryEmail,
            phoneE164: inlineFromText.phoneE164,
            orgWebsite: !isNewsOrAggregatorUrl(candidateUrl) ? candidateUrl : null,
            city: row.city || inlineFromText.city,
            state: row.state || inlineFromText.state,
            method: 'inline_post_text',
          };
        }

        // If it's a Reddit/Apple/YouTube internal URL with no external author_url, mark crawled without fetching
        try {
          const h = new URL(candidateUrl).hostname.toLowerCase();
          if (
            hostMatchesDomainList(h, [
              'reddit.com',
              'apple.com',
              'youtube.com',
              'youtu.be',
              'stackexchange.com',
              'ycombinator.com',
              'twoplustwo.com',
            ])
          ) {
            return { row, email: null, phoneE164: null, orgWebsite: null, method: 'skipped_forum_host' };
          }
        } catch {
          return { row, email: null, phoneE164: null, orgWebsite: null, method: 'invalid_url' };
        }

        const firstCrawl = await crawlWebsiteForVerifiedContacts(candidateUrl, {
          fetchImpl,
          timeoutMs: 2800,
          followContactPages: !isNewsOrAggregatorUrl(candidateUrl),
        });

        // If `candidateUrl` was a news article (or redirected to one), hop to the external charity/league/club domain cited in the article!
        if (
          (!firstCrawl.primaryEmail || isNewsOrAggregatorUrl(firstCrawl.finalUrl || candidateUrl)) &&
          Array.isArray(firstCrawl.outboundOrgUrls) &&
          firstCrawl.outboundOrgUrls.length > 0
        ) {
          for (const extOrgUrl of firstCrawl.outboundOrgUrls.slice(0, 2)) {
            const orgCrawl = await crawlWebsiteForVerifiedContacts(extOrgUrl, {
              fetchImpl,
              timeoutMs: 2600,
              followContactPages: true,
            });
            if (orgCrawl.primaryEmail) {
              return {
                row,
                email: orgCrawl.primaryEmail,
                phoneE164: orgCrawl.phoneE164,
                orgWebsite: orgCrawl.finalUrl || extOrgUrl,
                city: row.city || orgCrawl.city,
                state: row.state || orgCrawl.state,
                method: `outbound_org_${orgCrawl.primaryEmailMethod || 'website'}`,
              };
            }
          }
        }

        if (firstCrawl.primaryEmail && !isNewsOrAggregatorUrl(firstCrawl.finalUrl || candidateUrl)) {
          return {
            row,
            email: firstCrawl.primaryEmail,
            phoneE164: firstCrawl.phoneE164,
            orgWebsite: firstCrawl.finalUrl || candidateUrl,
            city: row.city || firstCrawl.city,
            state: row.state || firstCrawl.state,
            method: firstCrawl.primaryEmailMethod || 'direct_org_website',
          };
        }

        return {
          row,
          email: null,
          phoneE164: firstCrawl.phoneE164 || null,
          orgWebsite: !isNewsOrAggregatorUrl(firstCrawl.finalUrl || candidateUrl)
            ? firstCrawl.finalUrl || candidateUrl
            : null,
          city: row.city || firstCrawl.city || null,
          state: row.state || firstCrawl.state || null,
          method: 'no_email_found',
        };
      })
    );

    for (const item of crawledBatch) {
      scanned += 1;
      const { row, email, phoneE164, orgWebsite, city, state, method } = item;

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

      if (dryRun) {
        items.push({ socialLeadId: row.id, email, orgWebsite, method, dryRun: true });
        continue;
      }

      const orgTitle =
        extractOrganizationTitleFromLead(row.raw_text || '', row.author_handle || '') ||
        row.author_handle ||
        'Poker Event Organizer';

      const sourceTypeByVert = {
        charities: 'charity_event_website',
        bar_leagues: 'league_website',
        casino_vendors: 'vendor_website',
        poker_clubs: 'club_website',
      };

      const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
        email,
        phoneE164,
        prospectName: orgTitle,
        organizationName: orgTitle,
        vertical: row.vertical || 'charities',
        sourceType: sourceTypeByVert[row.vertical] || 'social_lead_website',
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

  return { scanned, emailsExtracted, queuedCount, items };
}

function parseDuckDuckGoOrBingWebResults(rawHtmlOrXml) {
  const text = String(rawHtmlOrXml || '');
  const results = [];
  const seenOrigins = new Set();

  // 1. Bing RSS `<item><title>...<link>...<description>...`
  const itemRe = /<item\b[\s\S]*?<\/item>/gi;
  let im;
  while ((im = itemRe.exec(text)) !== null && results.length < 16) {
    const block = im[0];
    const title = cleanXmlOrHtmlToPlainText((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(block) || [])[1] || '');
    const rawLink = cleanXmlOrHtmlToPlainText((/<link[^>]*>([\s\S]*?)<\/link>/i.exec(block) || [])[1] || '');
    const desc = cleanXmlOrHtmlToPlainText((/<description[^>]*>([\s\S]*?)<\/description>/i.exec(block) || [])[1] || '');
    if (!rawLink || !isSafePublicCrawlUrl(rawLink) || isNewsOrAggregatorUrl(rawLink)) continue;
    try {
      const u = new URL(rawLink);
      if (seenOrigins.has(u.origin)) continue;
      seenOrigins.add(u.origin);
      results.push({ url: u.href, title: title || u.hostname, snippet: desc });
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
    if (!isSafePublicCrawlUrl(decoded) || isNewsOrAggregatorUrl(decoded)) continue;
    try {
      const u = new URL(decoded);
      if (seenOrigins.has(u.origin)) continue;
      seenOrigins.add(u.origin);
      results.push({ url: u.href, title: u.hostname.replace(/^www\./, ''), snippet: '' });
    } catch {
      /* ignore */
    }
  }

  return results;
}

/**
 * PIPELINE 3: Direct Multi-Vertical Web Organizer Discovery across all 64 US Metros.
 * Queries zero-auth public web search feeds for standalone charity poker nights,
 * bar poker leagues, poker clubs, home-game leagues, campus clubs, and casino
 * rental companies, crawls their live websites for verified contact emails, and
 * enqueues them automatically.
 */
export async function discoverDirectWebOrganizerWebsites(
  supabase,
  {
    referenceDate = new Date(),
    maxSitesToCrawl = 6,
    fetchImpl = globalThis.fetch,
    dryRun = false,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || typeof fetchImpl !== 'function') {
    return { queriesRun: 0, sitesCrawled: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();
  const shard = selectHourlyMetroQueryShard(refDate, US_POKER_METRO_ROTATION_SHARDS);
  const metros = Array.isArray(shard?.metros) && shard.metros.length > 0
    ? shard.metros.slice(0, 2)
    : [{ city: 'Austin', state: 'TX' }, { city: 'Chicago', state: 'IL' }];

  const hourIndex = Math.floor(refDate.getTime() / (60 * 60 * 1000));
  const chosenTemplates = [
    DIRECT_WEB_DISCOVERY_TEMPLATES[hourIndex % DIRECT_WEB_DISCOVERY_TEMPLATES.length],
    DIRECT_WEB_DISCOVERY_TEMPLATES[(hourIndex + 2) % DIRECT_WEB_DISCOVERY_TEMPLATES.length],
  ];

  const discoveredTargets = [];
  const seenOrigins = new Set();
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
        for (const hit of parseDuckDuckGoOrBingWebResults(xml)) {
          const origin = new URL(hit.url).origin;
          if (seenOrigins.has(origin)) continue;
          const combined = `${hit.title} ${hit.snippet}`;
          if (combined.trim() && (isAgilePlanningPokerNoise(combined) || isNonPokerHarvestNoise(combined))) {
            continue;
          }
          seenOrigins.add(origin);
          discoveredTargets.push({
            ...hit,
            vertical: inferOrganizerHarvestVertical(combined, tpl.vertical),
            metro,
            query,
          });
        }
      }
    } catch {
      /* non-fatal public web search */
    }
  }

  const targets = discoveredTargets.slice(0, Math.max(1, Math.min(10, Number(maxSitesToCrawl) || 6)));
  let sitesCrawled = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  const crawledSites = await Promise.all(
    targets.map(async (target) => {
      const crawled = await crawlWebsiteForVerifiedContacts(target.url, {
        fetchImpl,
        timeoutMs: 2800,
        followContactPages: true,
      });
      return { target, crawled };
    })
  );

  for (const { target, crawled } of crawledSites) {
    sitesCrawled += 1;
    if (!crawled.primaryEmail) continue;
    emailsExtracted += 1;

    const orgName =
      cleanXmlOrHtmlToPlainText(target.title || '')
        .split(/\s+[|-]\s+/)[0]
        .trim()
        .slice(0, 120) ||
      new URL(target.url).hostname.replace(/^www\./, '');

    if (dryRun) {
      items.push({
        url: crawled.finalUrl || target.url,
        organizationName: orgName,
        email: crawled.primaryEmail,
        vertical: target.vertical,
        dryRun: true,
      });
      continue;
    }

    // Record in growth_social_leads for full provenance + CRM visibility
    let socialLeadId = null;
    try {
      const refCode = generateRefCode();
      const handle = normalizeHandle(new URL(target.url).hostname.replace(/^www\./, ''));
      const rawText = [target.title, target.snippet, `Verified contact extracted from ${crawled.finalUrl || target.url}`]
        .filter(Boolean)
        .join(' - ')
        .slice(0, 1800);
      const prebuiltPath = buildPersonalizedStartAssetPath(target.vertical, {
        organizationName: orgName,
        city: crawled.city || target.metro?.city,
        state: crawled.state || target.metro?.state,
      });
      const { data: socRow } = await supabase
        .from('growth_social_leads')
        .upsert(
          {
            ref_code: refCode,
            vertical: toDbGrowthVertical(target.vertical),
            language: 'en',
            platform: 'web',
            source_kind: 'website_scrape',
            author_handle: orgName.slice(0, 100),
            normalized_handle: handle || 'web_organizer',
            author_url: sanitizeHttpUrl(new URL(target.url).origin, 300),
            post_url: sanitizeHttpUrl(crawled.finalUrl || target.url, 500),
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
            extracted_website: sanitizeHttpUrl(crawled.finalUrl || target.url, 500),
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
      phoneE164: crawled.phoneE164,
      prospectName: orgName,
      organizationName: orgName,
      vertical: target.vertical,
      sourceType: 'public_web_scrape',
      sourceUrl: crawled.finalUrl || target.url,
      websiteUrl: crawled.finalUrl || target.url,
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
 * Runs all 3 autonomous scraping & deep contact-extraction pipelines in a
 * bounded ~8-second budget and returns unified telemetry.
 */
export async function runAutonomousMultiSourceLeadScraper(
  supabase,
  {
    referenceDate = new Date(),
    venueBatchSize = 10,
    socialBatchSize = 10,
    webDiscoveryBatchSize = 5,
    fetchImpl = globalThis.fetch,
    dryRun = false,
  } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();

  const [venuesRes, socialRes, webRes] = await Promise.all([
    crawlUnclaimedPokerVenuesForOutreach(supabase, {
      batchSize: venueBatchSize,
      fetchImpl,
      dryRun,
      nowIso,
    }).catch((err) => ({
      scanned: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      items: [],
      error: String(err?.message || 'venue_crawl_failed').slice(0, 120),
    })),
    crawlHarvestedLeadsForDirectContacts(supabase, {
      batchSize: socialBatchSize,
      fetchImpl,
      dryRun,
      nowIso,
    }).catch((err) => ({
      scanned: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      items: [],
      error: String(err?.message || 'social_crawl_failed').slice(0, 120),
    })),
    discoverDirectWebOrganizerWebsites(supabase, {
      referenceDate: refDate,
      maxSitesToCrawl: webDiscoveryBatchSize,
      fetchImpl,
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

  return {
    ok: true,
    dryRun: Boolean(dryRun),
    recordedAt: nowIso,
    totalScanned:
      Number(venuesRes.scanned || 0) +
      Number(socialRes.scanned || 0) +
      Number(webRes.sitesCrawled || 0),
    totalEmailsExtracted:
      Number(venuesRes.emailsExtracted || 0) +
      Number(socialRes.emailsExtracted || 0) +
      Number(webRes.emailsExtracted || 0),
    totalQueuedForOutreach:
      Number(venuesRes.queuedCount || 0) +
      Number(socialRes.queuedCount || 0) +
      Number(webRes.queuedCount || 0),
    venues: venuesRes,
    harvestedLeads: socialRes,
    directWeb: webRes,
  };
}
