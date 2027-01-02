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
import { inflateRawSync, inflateSync, unzipSync } from 'node:zlib';
import {
  ALLOWED_OUTREACH_SOURCE_TYPES,
  ALLOWED_OUTREACH_STATUSES,
  US_POKER_METRO_ROTATION_SHARDS,
  US_STATE_IANA_TIMEZONES,
  buildPersonalizedProspectJaqkUrl,
  buildPersonalizedStartAssetPath,
  cleanXmlOrHtmlToPlainText,
  describeExploredCommanderSurfaces,
  extractGeoFromPokerText,
  extractOrganizationTitleFromLead,
  generateRefCode,
  generateTableCode,
  hasCommercialProspectPageSignals,
  inferOrganizerHarvestVertical,
  isAggregatorPublisherOrgName,
  isAgilePlanningPokerNoise,
  isDisqualifiedOutreachDomainOrOrg,
  isNonPokerHarvestNoise,
  isSyntheticOrInternalLeadContact,
  normalizeHandle,
  firstBusinessPhone,
  normalizePhoneE164,
  normalizeUsStateCode,
  resolveCommercialOrCharityVertical,
  resolveProspectTimezoneFromState,
  resolveVerticalClubJaqkDemoPath,
  sanitizeHttpUrl,
  scorePreEventBuyingWindowPriority,
  selectHourlyMetroQueryShard,
  toDbGrowthRoleType,
  toDbGrowthVertical,
} from './pokerLeadEngine.mjs';

export {
  buildPersonalizedProspectJaqkUrl,
  describeExploredCommanderSurfaces,
  resolveVerticalClubJaqkDemoPath,
};

export const CURRENT_OUTREACH_EXTRACTOR_VERSION = 17;
// A room changes its email, its website or its doors. Each is read again after this long.
export const VENUE_CONTACT_RECHECK_DAYS = 30;

const validAutoOutreachSourceTypeList = [
  'poker_venue_website',
  'social_lead_website',
  'charity_event_website',
  'league_website',
  'vendor_website',
  'club_website',
  'public_web_scrape',
  'poker_series_website',
  'propublica_nonprofit',
  'creator_channel',
  'meetup_event_website',
  'poker_tour_registry',
  'bar_league_network',
  'charitable_gaming_supplier',
  'inbound_referral',
  'facebook_page_rescue',
  'domain_search_rescue',
  'player_demand_trigger',
];
const VALID_AUTO_OUTREACH_SOURCE_TYPE_SET = new Set(validAutoOutreachSourceTypeList);
Object.defineProperty(validAutoOutreachSourceTypeList, 'has', {
  value: (v) => VALID_AUTO_OUTREACH_SOURCE_TYPE_SET.has(String(v || '').trim().toLowerCase()),
  enumerable: false,
});
export const VALID_AUTO_OUTREACH_SOURCE_TYPES = Object.freeze(validAutoOutreachSourceTypeList);

const AUTO_OUTREACH_SUBSOURCE_TO_SOURCE_TYPE = Object.freeze({
  host_venue_email: 'poker_series_website',
  series_pdf_flyer: 'poker_series_website',
  series_pdf: 'poker_series_website',
  series_structure_pdf: 'poker_series_website',
  series_schedule_pdf: 'poker_series_website',
  series_website: 'poker_series_website',
  series_source_url: 'poker_series_website',
  pdf_structure: 'poker_series_website',
  bounce_domain_rescue: 'domain_search_rescue',
  domain_rescue: 'domain_search_rescue',
  annual_gala_recap: 'charity_event_website',
  charity_gala_recap: 'charity_event_website',
  gala_recap: 'charity_event_website',
  facebook_rescue: 'facebook_page_rescue',
  tour_registry: 'poker_tour_registry',
  propublica: 'propublica_nonprofit',
  venue_website: 'poker_venue_website',
});

export function normalizeAutoOutreachSourceType(rawSourceType) {
  const clean = String(rawSourceType ?? '')
    .trim()
    .toLowerCase();
  if (VALID_AUTO_OUTREACH_SOURCE_TYPE_SET.has(clean)) {
    return clean;
  }
  if (clean && AUTO_OUTREACH_SUBSOURCE_TO_SOURCE_TYPE[clean]) {
    return AUTO_OUTREACH_SUBSOURCE_TO_SOURCE_TYPE[clean];
  }
  return 'public_web_scrape';
}

export {
  ALLOWED_OUTREACH_SOURCE_TYPES,
  ALLOWED_OUTREACH_STATUSES,
  US_STATE_IANA_TIMEZONES,
  hasCommercialProspectPageSignals,
  isAggregatorPublisherOrgName,
  isDisqualifiedOutreachDomainOrOrg,
  resolveCommercialOrCharityVertical,
  resolveProspectTimezoneFromState,
  scorePreEventBuyingWindowPriority,
};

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
export const SPORTS_MEDIA_AND_GAMBLING_AFFILIATE_DOMAINS = Object.freeze([
  'actionnetwork.com',
  'oddsshark.com',
  'vegasinsider.com',
  'covers.com',
  'draftkings.com',
  'fanduel.com',
  'betmgm.com',
  'espn.com',
  'cbssports.com',
  'bleacherreport.com',
  'sbnation.com',
  'theathletic.com',
  'rotowire.com',
  'fantasypros.com',
  'gambling.com',
  'usbets.com',
  'legalsportsreport.com',
]);

export const SPORTS_AND_ENTERTAINMENT_PORTAL_DOMAINS = Object.freeze([
  'nhl.com',
  'nba.com',
  'nfl.com',
  'mlb.com',
  'mls.com',
  'ticketmaster.com',
  'stubhub.com',
  'seatgeek.com',
  ...SPORTS_MEDIA_AND_GAMBLING_AFFILIATE_DOMAINS,
]);

const SCRAPER_MEGA_COMPETITOR_DOMAINS = Object.freeze([
  'wsop.com',
  'wpt.com',
  'worldpokertour.com',
  'pokerstars.com',
  'pokerstarslive.com',
  'ggpoker.com',
  'pokeratlas.com',
  'hendonmob.com',
  'thehendonmob.com',
]);

const NEWS_AND_AGGREGATOR_DOMAINS = Object.freeze([
  ...SPORTS_AND_ENTERTAINMENT_PORTAL_DOMAINS,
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
  // Reference works, never a prospect. On 2027-01-01 Ballotpedia was waiting for
  // approval and three rooms carried the Cambridge Dictionary's social pages.
  'ballotpedia.org',
  'votesmart.org',
  'opensecrets.org',
  'cambridge.org',
  'merriam-webster.com',
  'dictionary.com',
  'thefreedictionary.com',
  'britannica.com',
  'wiktionary.org',
]);

const SOCIAL_PROFILE_DOMAINS = Object.freeze([
  'facebook.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  'linktr.ee',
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

export const BLOCKED_DEPARTMENT_EMAIL_LOCAL_PARTS = Object.freeze([
  'hr',
  'humanresources',
  'human-resources',
  'careers',
  'jobs',
  'recruiting',
  'recruitment',
  'talent',
  'mediarelations',
  'media-relations',
  'press',
  'publicrelations',
  'pr',
  'webaccess',
  'accessibility',
  'ada',
  'boxoffice',
  'tickets',
  'ticketing',
  'legal',
  'privacy',
  'dmca',
  'copyright',
  'billing',
  'ap',
  'ar',
  'payroll',
  'accounting',
  'compliance',
  'abuse',
  'security',
  'postmaster',
  'webmaster',
  'hostmaster',
  'noreply',
  'no-reply',
  'donotreply',
  'do-not-reply',
  'mailer-daemon',
  // Read on 2026-12-31 from casino pages as if they were the poker room.
  'safeguarding',
  'onlinecustomerservice',
  'reservations',
  'concierge',
  'weddings',
  'guestrelations',
  'eventrequest',
  'email',
  'mobileapp',
  'hotelsup',
  'mythoughts',
  'guestfeedback',
  'guest.services',
  'programs',
]);

const BLOCKED_DEPARTMENT_LOCAL_EXACT_SET = new Set(
  BLOCKED_DEPARTMENT_EMAIL_LOCAL_PARTS.map((p) => p.toLowerCase())
);
const BLOCKED_DEPARTMENT_LOCAL_COMPACT_SET = new Set(
  BLOCKED_DEPARTMENT_EMAIL_LOCAL_PARTS.map((p) => p.toLowerCase().replace(/[^a-z0-9]/g, ''))
);

export function isBlockedDepartmentEmailLocalPart(rawLocal) {
  const local = String(rawLocal || '')
    .trim()
    .toLowerCase()
    .split('+')[0];
  if (!local) return false;
  if (BLOCKED_DEPARTMENT_LOCAL_EXACT_SET.has(local)) return true;
  const compact = local.replace(/[-_.]/g, '');
  if (BLOCKED_DEPARTMENT_LOCAL_COMPACT_SET.has(compact)) return true;
  const firstToken = local.split(/[._-]/)[0] || '';
  if (firstToken && BLOCKED_DEPARTMENT_LOCAL_EXACT_SET.has(firstToken)) return true;
  for (const prefix of BLOCKED_DEPARTMENT_EMAIL_LOCAL_PARTS) {
    if (
      local.startsWith(`${prefix}.`) ||
      local.startsWith(`${prefix}_`) ||
      local.startsWith(`${prefix}-`)
    ) {
      return true;
    }
  }
  return false;
}

const BLOCKED_EMAIL_LOCAL_PREFIX_RE =
  /^(?:no[-_.]?reply|donotreply|do[-_.]?not[-_.]?reply|mailer[-_.]?daemon|postmaster|bounce[s]?|abuse|dmca|privacy|legal|copyright|compliance|security|fraud|phishing|spam|webmaster|hostmaster|root|sysadmin|devops|noreply[-_.]|editor[s]?(?:$|[-_.])|editorial(?:$|[-_.])|newsroom(?:$|[-_.])|newstips(?:$|[-_.])|tips(?:$|[-_.])|letters(?:$|[-_.])|corrections(?:$|[-_.])|advertising(?:$|[-_.])|adops(?:$|[-_.])|classifieds(?:$|[-_.])|subscriptions?(?:$|[-_.])|circulation(?:$|[-_.])|obituaries(?:$|[-_.])|reporter(?:$|[-_.])|journalist(?:$|[-_.])|pressrelease(?:$|[-_.])|syndication(?:$|[-_.])|(?:hr|human[-_.]?resources|careers?|jobs|recruit(?:ing|ment|er)?|employment|media[-_.]?relations|web[-_.]?access|accessibility)(?:$|[-_.]))/i;

const NEWSPAPER_PUBLISHER_DOMAIN_RE =
  /(?:dailypress|dailynews|herald|tribune|gazette|chronicle|inquirer|reviewjournal|post-gazette|newstimes|newspaper|pressdemocrat|mercurynews|bostonherald|nydailynews|detroitnews|dallasnews|houstonchronicle|sfchronicle|azcentral|oregonlive)/i;

const ASSET_EXTENSION_RE =
  /\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif|css|less|scss|m?js|ts|tsx|jsx|json|xml|woff2?|ttf|eot|otf|mp4|webm|mp3|wav|pdf|zip)$/i;

const HIGH_VALUE_ROLE_PREFIXES = Object.freeze([
  'td',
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
  /(?:\/|^)(?:contact(?:[-_]us)?|about(?:[-_]us)?|poker(?:[-_]room)?|tournaments?|host[-_]a[-_](?:league|game|event)|venue[-_]owners?|partners?(?:hips?)?|privacy(?:[-_]policy)?|terms(?:[-_]of[-_](?:service|use))?|careers?|jobs?|memberships?|private[-_]events?|events?|book(?:ing)?|host|charit(?:y|ies)|rentals?|locations?|connect|staff|team|rules)(?:\/|\.html?|$)/i;

const FALLBACK_SUBPAGE_PROBE_PATHS = Object.freeze([
  '/contact',
  '/contact-us',
  '/about',
  '/about-us',
  '/poker',
  '/tournaments',
  '/membership',
  '/private-events',
  '/events',
  '/privacy-policy',
  '/privacy',
  '/terms',
  '/careers',
  '/jobs',
]);

const TOURNAMENT_PDF_LINK_RE = /\.pdf(?:$|[?#])/i;
const TOURNAMENT_PDF_HINT_RE =
  /(?:structure|schedule|tournament|poker|series|blind|flyer|sheet|event|calendar|rules)/i;

export const CHARITABLE_GAMING_SUPPLIER_STATES = Object.freeze([
  'MI',
  'IL',
  'OH',
  'IN',
  'NH',
  'MN',
  'ND',
  'VA',
]);

export const BAR_NETWORK_AND_CHARITABLE_SUPPLIER_QUERIES = Object.freeze([
  {
    query: '"bar poker league" "locations" "contact"',
    vertical: 'bar_leagues',
    sourceType: 'bar_league_network',
    state: null,
  },
  {
    query: '"pub poker league" "host a game"',
    vertical: 'bar_leagues',
    sourceType: 'bar_league_network',
    state: null,
  },
  {
    query: '"free poker league" "bars" "schedule"',
    vertical: 'bar_leagues',
    sourceType: 'bar_league_network',
    state: null,
  },
  {
    query: 'Michigan "millionaire party" poker supplier OR "charity poker" contact',
    vertical: 'casino_vendors',
    sourceType: 'charitable_gaming_supplier',
    state: 'MI',
  },
  {
    query: 'Illinois "charitable games" poker night supplier OR operator contact',
    vertical: 'casino_vendors',
    sourceType: 'charitable_gaming_supplier',
    state: 'IL',
  },
  {
    query: 'Ohio "monte carlo" OR "charity poker" festival tables supplier contact',
    vertical: 'casino_vendors',
    sourceType: 'charitable_gaming_supplier',
    state: 'OH',
  },
  {
    query: 'Indiana "charity gaming" poker night festival supplier OR operator contact',
    vertical: 'casino_vendors',
    sourceType: 'charitable_gaming_supplier',
    state: 'IN',
  },
  {
    query: 'New Hampshire "charitable gaming" poker room operator contact',
    vertical: 'casino_vendors',
    sourceType: 'charitable_gaming_supplier',
    state: 'NH',
  },
  {
    query: 'Minnesota "bar poker" OR "charitable gambling" poker tournament operator contact',
    vertical: 'casino_vendors',
    sourceType: 'charitable_gaming_supplier',
    state: 'MN',
  },
  {
    query: 'North Dakota "charitable gaming" poker tournament operator contact',
    vertical: 'casino_vendors',
    sourceType: 'charitable_gaming_supplier',
    state: 'ND',
  },
  {
    query: 'Virginia "charitable gaming" texas holdem poker operator contact',
    vertical: 'casino_vendors',
    sourceType: 'charitable_gaming_supplier',
    state: 'VA',
  },
]);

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
  charity: 1,
  series: 2,
  tour: 2,
  casino: 3,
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
export const MX_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MX_CACHE_MAX_ENTRIES = 2000;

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

export function isBlockedSportsMediaOrAffiliateDomain(rawVal) {
  const host = extractCleanHostnameForCheck(rawVal);
  if (!host || !host.includes('.')) return false;
  return hostMatchesDomainList(host, SPORTS_MEDIA_AND_GAMBLING_AFFILIATE_DOMAINS);
}

/**
 * Strictly validates whether a scraped email is a genuine, contactable business
 * or organizer email (never an image filename, noreply address, news reporter,
 * non-decision-maker department inbox, sports-betting media / gambling affiliate,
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
  if (BLOCKED_EMAIL_LOCAL_PREFIX_RE.test(local) || isBlockedDepartmentEmailLocalPart(local)) {
    return false;
  }
  if (/^[0-9a-f]{24,}$/.test(local) || /^\d{7,}$/.test(local)) return false;

  if (hostMatchesDomainList(domain, SPORTS_MEDIA_AND_GAMBLING_AFFILIATE_DOMAINS)) {
    return false;
  }

  // Reject external PR / ad agency domains unless the scraped page itself shares the same registrable root domain
  if (hostMatchesDomainList(domain, EXTERNAL_PR_AND_AD_AGENCY_DOMAINS)) {
    const pageRoot = registrableDomainApprox(pageHost);
    const emailRoot = registrableDomainApprox(domain);
    if (!pageRoot || pageRoot !== emailRoot) {
      return false;
    }
  }

  if (BLOCKED_EMAIL_DOMAINS.has(domain) || NEWSPAPER_PUBLISHER_DOMAIN_RE.test(domain)) {
    // Allow personal yahoo mailbox ONLY when explicitly structured or from verified registry/snapshot/page-rescue sources
    const normalizedMethod = String(sourceMethod || '').replace(/^outbound_org_/, '');
    const isPersonalAllowed =
      PERSONAL_MAILBOX_DOMAINS.has(domain) &&
      (normalizedMethod === 'mailto' ||
        normalizedMethod === 'cfemail' ||
        normalizedMethod === 'jsonld' ||
        normalizedMethod === 'host_venue_email' ||
        normalizedMethod === 'state_registry' ||
        normalizedMethod === 'venues_snapshot' ||
        normalizedMethod === 'facebook_page_rescue') &&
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

function cacheMxResult(domain, result, currentMs = Date.now()) {
  if (MX_VERIFICATION_CACHE.size >= MX_CACHE_MAX_ENTRIES) {
    const oldestKey = MX_VERIFICATION_CACHE.keys().next().value;
    if (oldestKey !== undefined) MX_VERIFICATION_CACHE.delete(oldestKey);
  }
  MX_VERIFICATION_CACHE.set(domain, {
    result,
    expiresAt: currentMs + MX_CACHE_TTL_MS,
  });
  return result;
}

export const PARKED_OR_SINKHOLE_MX_PATTERNS = Object.freeze([
  'sedoparking',
  'bodis',
  'parkingcrew',
  'above.com',
  'parklogic',
  'localhost',
  '0.0.0.0',
  '.invalid',
]);

export function isParkedOrSinkholeMxExchange(rawExchange) {
  const ex = String(rawExchange || '')
    .trim()
    .toLowerCase()
    .replace(/\.+$/, '');
  if (!ex || ex === '.' || ex === '0.0.0.0' || ex === '127.0.0.1' || ex === '::1') return true;
  if (ex === 'localhost' || ex.endsWith('.localhost')) return true;
  if (ex === 'invalid' || ex.endsWith('.invalid')) return true;
  if (ex === 'above.com' || ex.endsWith('.above.com')) return true;
  if (
    /(?:^|\.)(?:sedoparking|bodis|parkingcrew|parklogic)(?:\.|$)/i.test(ex)
  ) {
    return true;
  }
  return false;
}

function toDbMxCacheReason(jsReason, valid) {
  switch (jsReason) {
    case 'mx_verified':
    case 'mx_ok':
      return 'mx_ok';
    case 'implicit_a_record':
    case 'implicit_a_ok':
      return 'implicit_a_ok';
    case 'null_mx':
    case 'rfc7505_null_mx':
    case 'parked_or_sinkhole_mx':
      return 'rfc7505_null_mx';
    case 'no_mx_or_a':
      return 'no_mx_or_a';
    case 'nxdomain':
    case 'dns_error':
      return 'dns_error';
    default:
      return valid ? 'mx_ok' : 'unknown';
  }
}

function fromDbMxCacheRow(row) {
  const valid = Boolean(row.mx_valid);
  const dbReason = String(row.mx_reason || '');
  const exchange = typeof row.primary_exchange === 'string' && row.primary_exchange.trim()
    ? row.primary_exchange.trim()
    : null;
  if (!valid && exchange && isParkedOrSinkholeMxExchange(exchange)) {
    return {
      valid: false,
      reason: 'parked_or_sinkhole_mx',
      mxHost: exchange,
      cached: true,
    };
  }
  if (dbReason === 'mx_ok') {
    return {
      valid,
      reason: 'mx_verified',
      ...(exchange ? { mxHost: exchange } : {}),
      cached: true,
    };
  }
  if (dbReason === 'implicit_a_ok') {
    return { valid, reason: 'implicit_a_record', cached: true };
  }
  if (dbReason === 'rfc7505_null_mx') {
    return { valid: false, reason: 'null_mx', cached: true };
  }
  if (dbReason === 'no_mx_or_a') {
    return { valid: false, reason: 'no_mx_or_a', cached: true };
  }
  if (dbReason === 'dns_error') {
    return { valid, reason: valid ? 'dns_timeout_fail_soft' : 'nxdomain', cached: true };
  }
  return {
    valid,
    reason: valid ? 'mx_verified' : 'no_mx_or_a',
    ...(exchange ? { mxHost: exchange } : {}),
    cached: true,
  };
}

async function readPersistentMxCache(adm, domain, currentMs) {
  if (!adm || typeof adm.from !== 'function') return null;
  try {
    const { data, error } = await adm
      .from('growth_mx_domain_cache')
      .select('domain, mx_valid, mx_reason, primary_exchange, checked_at, expires_at')
      .eq('domain', domain)
      .limit(1);
    if (error || !data) return null;
    const row = Array.isArray(data) ? data[0] || null : data;
    if (!row || row.domain !== domain || typeof row.mx_valid !== 'boolean') return null;
    const expMs = Date.parse(String(row.expires_at || ''));
    if (!Number.isFinite(expMs) || expMs <= currentMs) return null;
    return fromDbMxCacheRow(row);
  } catch {
    return null;
  }
}

async function writePersistentMxCache(adm, domain, result, currentMs) {
  if (!adm || typeof adm.from !== 'function' || !result) return;
  if (result.reason === 'dns_timeout_fail_soft') return;
  const checkedAtIso = new Date(currentMs).toISOString();
  const expiresAtIso = new Date(currentMs + MX_CACHE_TTL_MS).toISOString();
  try {
    await adm.from('growth_mx_domain_cache').upsert(
      {
        domain,
        mx_valid: Boolean(result.valid),
        mx_reason: toDbMxCacheReason(result.reason, result.valid),
        primary_exchange: result.mxHost || null,
        checked_at: checkedAtIso,
        expires_at: expiresAtIso,
      },
      { onConflict: 'domain' }
    );
  } catch {
    /* graceful compatibility with mock clients lacking growth_mx_domain_cache */
  }
}

/**
 * Pre-send DNS `MX` + RFC 7505 Null-MX (`0 .`) + IPv4 `A`-record fallback verifier.
 * Maintains a 7-day in-memory `Map` cache AND reads/upserts `public.growth_mx_domain_cache`
 * when `adm` is supplied.
 */
export async function verifyEmailDomainMxRecords(
  domainOrEmail,
  {
    resolver = null,
    dnsResolver = null,
    adm = null,
    supabase = null,
    nowMs = null,
    timeoutMs = 1800,
  } = {}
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

  const activeResolver = resolver || dnsResolver || null;
  const dbClient = adm || supabase || null;
  const currentMs =
    nowMs !== null && nowMs !== undefined && Number.isFinite(Number(nowMs))
      ? Number(nowMs)
      : Date.now();

  // 1. Check persistent 7-day Supabase `growth_mx_domain_cache` when `adm` is supplied
  if (dbClient) {
    const dbCached = await readPersistentMxCache(dbClient, domain, currentMs);
    if (dbCached) {
      cacheMxResult(domain, dbCached, currentMs);
      return dbCached;
    }
  }

  // 2. Check 7-day in-memory cache
  const memCached = MX_VERIFICATION_CACHE.get(domain);
  if (memCached && memCached.expiresAt > currentMs) {
    return memCached.result;
  }
  if (memCached) MX_VERIFICATION_CACHE.delete(domain);

  if (activeResolver === null && KNOWN_LIVE_PERSONAL_MX_DOMAINS.has(domain)) {
    const personalRes = {
      valid: true,
      reason: 'mx_verified',
      mxHost: domain,
    };
    cacheMxResult(domain, personalRes, currentMs);
    if (dbClient) await writePersistentMxCache(dbClient, domain, personalRes, currentMs);
    return personalRes;
  }

  const persistAndReturn = async (res) => {
    if (res.reason !== 'dns_timeout_fail_soft') {
      cacheMxResult(domain, res, currentMs);
      if (dbClient) {
        await writePersistentMxCache(dbClient, domain, res, currentMs);
      }
    }
    return res;
  };

  const resolveMxFn =
    typeof activeResolver?.resolveMx === 'function'
      ? activeResolver.resolveMx.bind(activeResolver)
      : dnsPromises.resolveMx;
  const resolve4Fn =
    activeResolver !== null
      ? typeof activeResolver?.resolve4 === 'function'
        ? activeResolver.resolve4.bind(activeResolver)
        : null
      : dnsPromises.resolve4;

  const tryImplicitIpv4Fallback = async () => {
    if (typeof resolve4Fn !== 'function') {
      return await persistAndReturn({ valid: false, reason: 'no_mx_or_a' });
    }
    try {
      const ipv4List = await withDnsTimeout(resolve4Fn(domain), timeoutMs);
      if (Array.isArray(ipv4List) && ipv4List.some((ip) => isPublicIpv4Address(ip))) {
        return await persistAndReturn({ valid: true, reason: 'implicit_a_record' });
      }
      return await persistAndReturn({ valid: false, reason: 'no_mx_or_a' });
    } catch (aErr) {
      const aCode = String(aErr?.code || '').toUpperCase();
      const aMsg = String(aErr?.message || '');
      if (aCode === 'ETIMEOUT' || aCode === 'TIMEOUT' || /timed?\s*out/i.test(aMsg)) {
        return { valid: true, reason: 'dns_timeout_fail_soft' };
      }
      return await persistAndReturn({ valid: false, reason: 'no_mx_or_a' });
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
      return await persistAndReturn({ valid: false, reason: 'null_mx' });
    }
    const sorted = [...nonNullExchanges].sort(
      (a, b) => (Number(a.priority) || 0) - (Number(b.priority) || 0)
    );
    const liveExchanges = sorted.filter((entry) => !isParkedOrSinkholeMxExchange(entry.exchange));
    if (liveExchanges.length === 0 || isParkedOrSinkholeMxExchange(sorted[0].exchange)) {
      return await persistAndReturn({
        valid: false,
        reason: 'parked_or_sinkhole_mx',
        mxHost: String(sorted[0].exchange).trim(),
      });
    }
    return await persistAndReturn({
      valid: true,
      reason: 'mx_verified',
      mxHost: String(liveExchanges[0].exchange).trim(),
    });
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
      return await persistAndReturn({ valid: false, reason: 'nxdomain' });
    }
    if (code === 'ENODATA' || code === 'ENOATTR') {
      return await tryImplicitIpv4Fallback();
    }
    // Fail-soft on transient resolver SERVFAIL / EAI_AGAIN without NXDOMAIN
    return { valid: true, reason: 'dns_timeout_fail_soft' };
  }
}

export const verifyRecipientDomainMx = verifyEmailDomainMxRecords;

export async function verifyPreSendOutreachMailbox(rawEmail, options = {}) {
  const cleanEmail = String(rawEmail || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { valid: false, reason: 'invalid_email' };
  }
  if (isBlockedSportsMediaOrAffiliateDomain(cleanEmail)) {
    return { valid: false, reason: 'blocked_sports_media_domain' };
  }
  if (
    !isEligibleScrapedOutreachEmail(cleanEmail, {
      sourceMethod: options?.sourceMethod || 'mailto',
    })
  ) {
    const local = cleanEmail.split('@')[0] || '';
    return {
      valid: false,
      reason: isBlockedDepartmentEmailLocalPart(local)
        ? 'blocked_department_role_inbox'
        : 'ineligible_email',
    };
  }
  return await verifyEmailDomainMxRecords(cleanEmail, options);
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

const ATTRIBUTABLE_OFF_DOMAIN_METHODS = new Set([
  'mailto',
  'cfemail',
  'pdf_structure',
  'direct_structure_pdf',
  'facebook_page_rescue',
  'domain_search_rescue',
  'bing_rss_offsite_rescue',
  'verified_domain_candidate_probe',
  'host_venue_email',
  'state_registry',
  'venues_snapshot',
]);

const TRUSTED_REGISTRY_OR_PAGE_RESCUE_METHODS = new Set([
  'state_registry',
  'venues_snapshot',
  'facebook_page_rescue',
]);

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
  const method = String(sourceMethod || '').replace(/^outbound_org_/, '');
  const isTrustedRegistryOrPageRescue = TRUSTED_REGISTRY_OR_PAGE_RESCUE_METHODS.has(method);
  let siteRoot = '';
  try {
    siteRoot = registrableDomainApprox(new URL(String(websiteUrl || '').trim()).hostname);
  } catch {
    siteRoot = '';
  }
  const emailRoot = registrableDomainApprox(domain);
  if (!emailRoot) return false;
  if (!siteRoot && !isTrustedRegistryOrPageRescue) return false;
  if (siteRoot && hostMatchesDomainList(siteRoot, NEWS_AND_AGGREGATOR_DOMAINS)) return false;
  if (siteRoot && siteRoot === emailRoot) return true;

  if (!ATTRIBUTABLE_OFF_DOMAIN_METHODS.has(method)) {
    return false;
  }
  if (PERSONAL_MAILBOX_DOMAINS.has(domain)) {
    return (
      method === 'mailto' ||
      method === 'cfemail' ||
      method === 'host_venue_email' ||
      isTrustedRegistryOrPageRescue
    );
  }

  if (isTrustedRegistryOrPageRescue) {
    return true;
  }

  const role = local.split(/[._-]/)[0];
  if (![...HIGH_VALUE_ROLE_PREFIXES, ...GENERAL_CONTACT_PREFIXES].includes(role)) return false;
  const emailBrand = emailRoot.split('.')[0];
  return (
    (Boolean(siteRoot) && sharesBrand(emailBrand, siteRoot.split('.')[0])) ||
    sharesBrand(emailBrand, organizationName)
  );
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
  } else if (
    sourceMethod === 'json_script' ||
    sourceMethod === 'pdf_structure' ||
    sourceMethod === 'facebook_page_rescue' ||
    sourceMethod === 'domain_search_rescue'
  ) {
    score += 15;
  }

  if (LOW_PRIORITY_PR_MARKETING_PREFIXES.some((prefix) => matchesLocalPrefix(local, prefix))) {
    score -= 18;
  } else if (
    ['td', 'tournaments', 'tournament', 'poker', 'pokerroom', 'cardroom'].some((prefix) =>
      matchesLocalPrefix(local, prefix)
    )
  ) {
    score += 30;
  } else if (HIGH_VALUE_ROLE_PREFIXES.some((prefix) => matchesLocalPrefix(local, prefix))) {
    score += 24;
  } else if (GENERAL_CONTACT_PREFIXES.some((prefix) => matchesLocalPrefix(local, prefix))) {
    score += 14;
  }

  return score;
}

function decodeBasicHtmlEntities(raw) {
  return String(raw || '')
    .replace(/&#64;|&#x0*40;/gi, '@')
    .replace(/&#46;|&#x0*2e;/gi, '.')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;/gi, ' - ')
    .replace(/&mdash;/gi, ' — ')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ');
}

function decodeJsonEscapedText(raw) {
  return String(raw || '')
    .replace(/\\u0040/gi, '@')
    .replace(/\\x40/gi, '@')
    .replace(/\\u002e/gi, '.')
    .replace(/\\x2e/gi, '.')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\//g, '/');
}

const DOMAIN_STEM_DICTIONARY_WORDS = Object.freeze([
  'foundation',
  'charitable',
  'tournaments',
  'tournament',
  'millionaire',
  'cardhouse',
  'cardroom',
  'pokerroom',
  'community',
  'veterans',
  'brothers',
  'knights',
  'columbus',
  'american',
  'charity',
  'nonprofit',
  'rotary',
  'legion',
  'eagles',
  'social',
  'casino',
  'gaming',
  'series',
  'classic',
  'league',
  'leagues',
  'rentals',
  'rental',
  'events',
  'lounge',
  'tavern',
  'center',
  'centre',
  'family',
  'poker',
  'cards',
  'card',
  'clubs',
  'club',
  'rooms',
  'room',
  'house',
  'haven',
  'lodge',
  'lions',
  'moose',
  'elks',
  'girls',
  'boys',
  'youth',
  'kids',
  'spades',
  'spade',
  'hearts',
  'diamonds',
  'diamond',
  'jacks',
  'jack',
  'jokers',
  'joker',
  'shuffle',
  'dealers',
  'dealer',
  'stacks',
  'stack',
  'chips',
  'chip',
  'blinds',
  'blind',
  'holdem',
  'omaha',
  'palace',
  'empire',
  'premier',
  'prime',
  'elite',
  'lucky',
  'golden',
  'silver',
  'emerald',
  'harbor',
  'river',
  'valley',
  'creek',
  'coast',
  'metro',
  'downtown',
  'uptown',
  'midtown',
  'central',
  'heart',
  'hope',
  'care',
  'night',
  'nights',
  'kings',
  'king',
  'queens',
  'queen',
  'royal',
  'flush',
  'texas',
  'austin',
  'dallas',
  'houston',
  'lone',
  'star',
  'aces',
  'ace',
  'tour',
  'pub',
  'bar',
]);

function humanizeDomainStemToOrgName(websiteUrl) {
  let host = '';
  try {
    host = new URL(String(websiteUrl || '').trim()).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    host = String(websiteUrl || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0];
  }
  if (!host) return 'Poker Organizer';
  const root = registrableDomainApprox(host);
  let stem = String(root.split('.')[0] || '').trim();
  if (!stem || isAggregatorPublisherOrgName(stem)) return 'Poker Organizer';

  // Strip trailing corporate/entity suffixes like "inc", "llc", "corp", "ltd", "org" when base >= 5 chars
  const strippedCorp = stem.replace(/(?:[-_])?(?:inc|llc|corp|ltd|org)$/i, '');
  if (strippedCorp.length >= 5) {
    stem = strippedCorp;
  }

  const rawChunks = stem
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d+)/g, '$1 $2')
    .replace(/(\d+)([a-zA-Z])/g, '$1 $2')
    .split(/[-_\s]+/)
    .filter(Boolean);

  const segmentConcatenatedWord = (chunk) => {
    const lower = chunk.toLowerCase();
    if (lower.length <= 4) return [lower];
    const memo = new Map();
    const solve = (idx) => {
      if (idx >= lower.length) return { matchedChars: 0, tokens: [] };
      if (memo.has(idx)) return memo.get(idx);
      let best = null;
      for (const word of DOMAIN_STEM_DICTIONARY_WORDS) {
        if (lower.startsWith(word, idx)) {
          const rest = solve(idx + word.length);
          const cand = {
            matchedChars: word.length + rest.matchedChars,
            tokens: [word, ...rest.tokens],
          };
          if (
            !best ||
            cand.matchedChars > best.matchedChars ||
            (cand.matchedChars === best.matchedChars && cand.tokens.length < best.tokens.length)
          ) {
            best = cand;
          }
        }
      }
      // Advance 1 unmatched char fallback
      const skip = solve(idx + 1);
      const mergedSkipTokens =
        skip.tokens.length > 0 && !DOMAIN_STEM_DICTIONARY_WORDS.includes(skip.tokens[0])
          ? [lower[idx] + skip.tokens[0], ...skip.tokens.slice(1)]
          : [lower[idx], ...skip.tokens];
      const skipCand = {
        matchedChars: skip.matchedChars,
        tokens: mergedSkipTokens,
      };
      if (!best || skipCand.matchedChars > best.matchedChars) {
        best = skipCand;
      }
      memo.set(idx, best);
      return best;
    };
    const res = solve(0);
    if (res.matchedChars >= Math.ceil(lower.length * 0.6) && res.tokens.every((t) => t.length >= 2)) {
      return res.tokens;
    }
    return [lower];
  };

  const words = [];
  for (const chunk of rawChunks) {
    for (const seg of segmentConcatenatedWord(chunk)) {
      if (seg) words.push(seg);
    }
  }

  const titleCased = words
    .map((w) => (/^\d+$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ')
    .trim();

  return titleCased || 'Poker Organizer';
}

const GENERIC_PAGE_TITLE_SEGMENT_RE =
  /^(?:home(?:\s+page)?|welcome|contact(?:\s+us)?|about(?:\s+us)?|index|untitled|official\s+(?:site|website)|poker(?:\s+organizer|\s+event\s+organizer)?|main\s+page|page\s+not\s+found|404)$/i;

function cleanSingleProspectOrgCandidate(rawValue) {
  let text = decodeBasicHtmlEntities(cleanXmlOrHtmlToPlainText(String(rawValue || '')))
    .replace(/^welcome\s+to\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  if (/^https?:\/\//i.test(text) || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(text)) {
    return '';
  }

  // Reject pure dollar/number/year strings immediately ("$30K", "30K", "100,000", "2027")
  if (/^\$?[\d,]+(?:\.\d+)?[kKmM]?$/.test(text)) {
    return '';
  }

  // Strip leading year 2024-2029 when followed by a real name
  const leadingYearMatch = /^202[4-9]\s+(.+)$/.exec(text);
  if (leadingYearMatch && (leadingYearMatch[1].match(/[a-zA-Z]/g) || []).length >= 3) {
    text = leadingYearMatch[1].trim();
  }

  // Strip explicit dollar amounts, K/M guarantees, GTD/prize-pool/main-event tokens
  text = text
    .replace(/\$[\d,]+(?:\.\d+)?[kKmM]?(?:\s*(?:gtd|guaranteed|prize\s*pool|added))?/gi, ' ')
    .replace(/\b\d+(?:,\d{3})+[kKmM]?(?:\s*(?:gtd|guaranteed|prize\s*pool|added))?\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?[kKmM]\b(?:\s*(?:gtd|guaranteed|prize\s*pool|added))?/gi, ' ')
    .replace(/^\$?\d+\s*(?:gtd|guaranteed|prize\s*pool)\b/gi, ' ')
    .replace(/\b(?:gtd|guaranteed|prize\s*pool|main\s*event(?:\s*#?\d+)?|event\s*#\d+)\b/gi, ' ')
    .replace(/^[\s\-:|/\u2013\u2014\u2022\u00b7,#]+|[\s\-:|/\u2013\u2014\u2022\u00b7,#]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Re-check leading year if exposed after stripping leading "$30K GTD 2026 ..."
  const secondYearMatch = /^202[4-9]\s+(.+)$/.exec(text);
  if (secondYearMatch && (secondYearMatch[1].match(/[a-zA-Z]/g) || []).length >= 3) {
    text = secondYearMatch[1]
      .replace(/^[\s\-:|/\u2013\u2014\u2022\u00b7,#]+|[\s\-:|/\u2013\u2014\u2022\u00b7,#]+$/g, '')
      .trim();
  }

  if (/^202[0-9]$/.test(text) || /^\$?[\d,]+(?:\.\d+)?[kKmM]?$/.test(text)) {
    return '';
  }

  const alphaCount = (text.match(/[a-zA-Z]/g) || []).length;
  if (
    alphaCount < 3 ||
    text.length > 140 ||
    GENERIC_PAGE_TITLE_SEGMENT_RE.test(text) ||
    isAggregatorPublisherOrgName(text)
  ) {
    return '';
  }

  return text;
}

/**
 * Sanitizes series & venue mail-merge organization names so prize-pool / GTD /
 * year / event-number tokens (`"$30K"`, `"$100,000 GTD"`, `"2027"`) never leak
 * into outbound emails, falling back cleanly to `fallbackName` (e.g. `hostVenue.name`)
 * or a Title-Cased domain label derived from `websiteUrl` (`spadessocial.com` -> `"Spades Social"`).
 */
export function sanitizeProspectOrganizationName(rawName, fallbackName = '', websiteUrl = '') {
  const cleanedPrimary = cleanSingleProspectOrgCandidate(rawName);
  if (cleanedPrimary) return cleanedPrimary;

  const cleanedFallback = cleanSingleProspectOrgCandidate(fallbackName);
  if (cleanedFallback) return cleanedFallback;

  if (websiteUrl && String(websiteUrl).trim()) {
    const fromDomain = humanizeDomainStemToOrgName(websiteUrl);
    if (fromDomain && fromDomain !== 'Poker Organizer') {
      return fromDomain;
    }
  }

  return 'Poker Organizer';
}

/**
 * Resolves the true destination organization name from HTML (`og:site_name`,
 * JSON-LD `Organization`/`NGO`/`LocalBusiness` `name`, cleaned `<title>`, or
 * humanized domain stem) whenever `fallbackName` is missing, a prize-pool stub
 * like `"$30K"`, or a news/search aggregator publisher like `"Yahoo"` or `"MSN"`.
 */
export function resolveTrueOrganizationNameFromHtml(html, fallbackName = '', websiteUrl = '') {
  const cleanCandidateName = (val) => {
    const cleaned = cleanSingleProspectOrgCandidate(val);
    return cleaned || null;
  };

  const validFallback = cleanCandidateName(fallbackName);
  if (validFallback) return validFallback;

  const sourceHtml = String(html || '').slice(0, 200_000);
  if (sourceHtml) {
    // 1. <meta property="og:site_name" content="...">
    const ogPatterns = [
      /<meta\b[^>]*?\bproperty\s*=\s*["']og:site_name["'][^>]*?\bcontent\s*=\s*["']([^"']{2,140})["']/i,
      /<meta\b[^>]*?\bcontent\s*=\s*["']([^"']{2,140})["'][^>]*?\bproperty\s*=\s*["']og:site_name["']/i,
      /<meta\b[^>]*?\bname\s*=\s*["']application-name["'][^>]*?\bcontent\s*=\s*["']([^"']{2,140})["']/i,
    ];
    for (const re of ogPatterns) {
      const m = re.exec(sourceHtml);
      if (m && m[1]) {
        const cleaned = cleanCandidateName(m[1]);
        if (cleaned) return cleaned;
      }
    }

    // 2. JSON-LD Organization / NGO / LocalBusiness name
    const ldRe = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let lm;
    while ((lm = ldRe.exec(sourceHtml)) !== null) {
      const rawJson = String(lm[1] || '').trim();
      if (!rawJson || rawJson.length > 80_000) continue;
      try {
        const parsed = JSON.parse(rawJson);
        const nodes = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.['@graph'])
            ? parsed['@graph']
            : [parsed];
        for (const node of nodes) {
          if (!node || typeof node !== 'object') continue;
          const types = [node['@type']].flat().map((t) => String(t || '').toLowerCase());
          const isOrgType = types.some((t) =>
            /(?:organization|ngo|nonprofit|localbusiness|entertainmentbusiness|casino|club|sportsactivitylocation|corporation|collegeoruniversity)/i.test(
              t
            )
          );
          if (isOrgType && typeof node.name === 'string') {
            const cleaned = cleanCandidateName(node.name);
            if (cleaned) return cleaned;
          }
        }
      } catch {
        const fallbackRe =
          /"@type"\s*:\s*"(?:Organization|NGO|NonprofitOrganization|LocalBusiness|Casino|EntertainmentBusiness)"[\s\S]{0,400}?"name"\s*:\s*"([^"]{2,140})"/i.exec(
            rawJson
          );
        if (fallbackRe && fallbackRe[1]) {
          const cleaned = cleanCandidateName(decodeJsonEscapedText(fallbackRe[1]));
          if (cleaned) return cleaned;
        }
      }
    }

    // 3. Cleaned <title> segments
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(sourceHtml);
    if (titleMatch && titleMatch[1]) {
      const rawTitle = decodeBasicHtmlEntities(cleanXmlOrHtmlToPlainText(titleMatch[1]));
      const segments = rawTitle
        .split(/\s*(?:\||[\u2013\u2014]|\s-\s|\s:\s|\u00b7|\/\/)\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const seg of segments) {
        const cleaned = cleanCandidateName(seg);
        if (cleaned) return cleaned;
      }
    }
  }

  // 4. Title-Cased domain stem fallback (`girlshaveninc.org` -> `"Girls Haven"`)
  return humanizeDomainStemToOrgName(websiteUrl);
}

const POKER_VENUE_HOMEPAGE_SIGNAL_RE =
  /\b(?:poker|hold\s*'?em|holdem|omaha|plo|nlh|card\s*(?:room|club|house)|social\s*club|casino|gaming|gambling|tournaments?|waitlist|jackpot|bad\s*beat|buy-?in|blinds?|freeroll|elks|rotary|legion|vfw|eagles|moose)\b/i;

const PARKED_OR_FOR_SALE_DOMAIN_RE =
  /\b(?:this\s+domain\s+(?:is\s+for\s+sale|may\s+be\s+for\s+sale|has\s+expired|is\s+parked)|domain\s+(?:is\s+)?for\s+sale|buy\s+this\s+domain|inquire\s+about\s+this\s+domain|hugedomains(?:\.com)?|sedoparking|sedo\.com|afternic(?:\.com)?|godaddy\s+domain\s+parking|parked\s+free,?\s+courtesy\s+of|dan\.com\/buy-domain|bodis\.com)\b/i;

const PARKED_OR_OFF_TOPIC_HOSTS = Object.freeze([
  ...SPORTS_AND_ENTERTAINMENT_PORTAL_DOMAINS,
  'hugedomains.com',
  'sedo.com',
  'sedoparking.com',
  'afternic.com',
  'bodis.com',
  'parkingcrew.net',
  'harkins.com',
  'amctheatres.com',
  'cinemark.com',
  'regmovies.com',
  'fandango.com',
  'imdb.com',
  'cardgames.io',
  'solitaired.com',
  '247freepoker.com',
  'arkadium.com',
  'poki.com',
  'crazygames.com',
  'miniclip.com',
  'pogo.com',
]);

function extractCleanHostnameForCheck(rawVal) {
  const raw = String(rawVal || '').trim();
  if (!raw) return '';
  if (raw.includes('@') && !raw.includes('://')) {
    return raw
      .slice(raw.lastIndexOf('@') + 1)
      .split(/[/?#\s]/)[0]
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/^www\./, '')
      .replace(/\.+$/, '');
  }
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/^www\./, '').replace(/\.+$/, '');
  } catch {
    return raw
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '')
      .replace(/^www\./, '')
      .replace(/\.+$/, '')
      .trim();
  }
}

function isScraperDisqualifiedDomainOrOrg(input = {}) {
  if (isDisqualifiedOutreachDomainOrOrg(input)) return true;
  const opts =
    typeof input === 'string'
      ? input.includes('@') && !input.includes('://')
        ? { email: input }
        : /^https?:\/\//i.test(input)
          ? { url: input }
          : { domain: input }
      : input && typeof input === 'object'
        ? input
        : {};
  for (const cand of [opts.domain, opts.url, opts.email]) {
    const host = extractCleanHostnameForCheck(cand);
    if (!host || !host.includes('.')) continue;
    if (
      hostMatchesDomainList(host, SPORTS_AND_ENTERTAINMENT_PORTAL_DOMAINS) ||
      hostMatchesDomainList(host, SCRAPER_MEGA_COMPETITOR_DOMAINS) ||
      hostMatchesDomainList(host, DIRECTORY_AGGREGATOR_DOMAINS) ||
      hostMatchesDomainList(host, PARKED_OR_OFF_TOPIC_HOSTS)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Classifies whether a discovered domain / URL / HTML page is a genuine commercial
 * or charitable poker prospect (never a pro-sports portal like `nhl.com`, ticketing
 * marketplace, news/directory aggregator, `.gov`, tourism bureau, or parked domain).
 */
export function classifyCommercialPokerProspect(input = {}, maybeHtml = '', maybeExtra = {}) {
  const opts =
    typeof input === 'string'
      ? {
          ...(input.includes('@') && !input.includes('://')
            ? { email: input }
            : /^https?:\/\//i.test(input)
              ? { url: input }
              : { domain: input }),
          html: typeof maybeHtml === 'string' ? maybeHtml : '',
          ...(maybeExtra && typeof maybeExtra === 'object' ? maybeExtra : {}),
        }
      : input && typeof input === 'object'
        ? input
        : {};

  const {
    url = '',
    domain = '',
    organizationName = '',
    vertical = '',
    email = '',
    html = '',
  } = opts;

  if (
    isScraperDisqualifiedDomainOrOrg({
      url,
      domain,
      organizationName,
      vertical,
      email,
    })
  ) {
    return {
      ok: false,
      eligible: false,
      valid: false,
      isProspect: false,
      disqualified: true,
      reason: 'disqualified_non_prospect_domain',
    };
  }

  for (const cand of [url, domain, email]) {
    const host = extractCleanHostnameForCheck(cand);
    if (!host || !host.includes('.')) continue;
    if (
      hostMatchesDomainList(host, SPORTS_AND_ENTERTAINMENT_PORTAL_DOMAINS) ||
      hostMatchesDomainList(host, NEWS_AND_AGGREGATOR_DOMAINS) ||
      hostMatchesDomainList(host, DIRECTORY_AGGREGATOR_DOMAINS) ||
      hostMatchesDomainList(host, PARKED_OR_OFF_TOPIC_HOSTS)
    ) {
      return {
        ok: false,
        eligible: false,
        valid: false,
        isProspect: false,
        disqualified: true,
        reason: 'blocked_portal_or_aggregator_domain',
      };
    }
  }

  if (typeof html === 'string' && html.trim()) {
    if (PARKED_OR_FOR_SALE_DOMAIN_RE.test(html)) {
      return {
        ok: false,
        eligible: false,
        valid: false,
        isProspect: false,
        disqualified: true,
        reason: 'parked_or_for_sale_domain',
      };
    }
    if (!hasCommercialProspectPageSignals(html, vertical)) {
      return {
        ok: false,
        eligible: false,
        valid: false,
        isProspect: false,
        disqualified: true,
        reason: 'missing_commercial_poker_signals',
      };
    }
  }

  return {
    ok: true,
    eligible: true,
    valid: true,
    isProspect: true,
    disqualified: false,
    reason: null,
  };
}

const ENTITY_DOMAIN_GENERIC_STOPWORDS = new Set([
  'poker',
  'club',
  'clubs',
  'card',
  'cards',
  'room',
  'house',
  'casino',
  'charity',
  'foundation',
  'knights',
  'royal',
  'kings',
  'lodge',
  'council',
  'chapter',
  'center',
  'group',
  'league',
  'tour',
  'series',
  'open',
  'event',
  'inc',
  'llc',
  'org',
  'the',
  'and',
  'for',
  'city',
]);

const ENTITY_GENERIC_VENUE_TAIL_WORDS = new Set([
  'poker',
  'club',
  'clubs',
  'card',
  'cards',
  'room',
  'house',
  'casino',
  'league',
  'tour',
  'series',
  'open',
  'event',
]);

const ENTITY_CONNECTOR_NOISE_WORDS = new Set([
  'the',
  'and',
  'for',
  'of',
  'in',
  'at',
  'by',
  'inc',
  'llc',
  'org',
  'corp',
  'ltd',
]);

const genericSingleTokenVenueWordList = [
  'grand',
  'oasis',
  'station',
  'palace',
  'royale',
  'royal',
  'crown',
  'diamond',
  'golden',
  'silver',
  'lucky',
  'ace',
  'aces',
  'kings',
  'queens',
  'club',
  'lounge',
  'social',
  'house',
  'room',
  'lodge',
  'post',
  'hall',
  'center',
  'resort',
  'park',
  'valley',
  'river',
  'bay',
  'star',
  'prime',
  'elite',
];
const GENERIC_SINGLE_TOKEN_VENUE_WORD_SET = new Set(genericSingleTokenVenueWordList);
Object.defineProperty(genericSingleTokenVenueWordList, 'has', {
  value: (w) => GENERIC_SINGLE_TOKEN_VENUE_WORD_SET.has(String(w || '').trim().toLowerCase()),
  enumerable: false,
});
export const GENERIC_SINGLE_TOKEN_VENUE_WORDS = Object.freeze(genericSingleTokenVenueWordList);

function countExplicitPokerFloorKeywords(rawText) {
  const normalized = decodeBasicHtmlEntities(String(rawText || ''))
    .replace(/[\u2018\u2019`]/g, "'")
    .toLowerCase();
  if (!normalized.trim()) return 0;

  let hits = 0;
  let maskedForStandalonePoker = normalized;

  if (/\bcharity\s+poker\b/i.test(normalized)) {
    hits += 1;
    maskedForStandalonePoker = maskedForStandalonePoker.replace(/\bcharity\s+poker\b/gi, ' ');
  }
  if (/\bmillionaire\s+part(?:y|ies)\b/i.test(normalized)) hits += 1;
  if (/\bpoker\b/i.test(maskedForStandalonePoker)) hits += 1;
  if (/\bhold'em\b/i.test(normalized)) hits += 1;
  if (/\bholdem\b/i.test(normalized)) hits += 1;
  if (/\bomaha\b/i.test(normalized)) hits += 1;
  if (/\bcardrooms?\b/i.test(normalized)) hits += 1;
  if (/\bcard\s+rooms?\b/i.test(normalized)) hits += 1;
  if (/\bcard\s+houses?\b/i.test(normalized)) hits += 1;
  if (/\bwait\s*-?\s*lists?\b/i.test(normalized)) hits += 1;
  if (/\bblinds\b/i.test(normalized)) hits += 1;
  if (/\bbuy\s*-\s*ins?\b|\bbuyins?\b/i.test(normalized)) hits += 1;
  if (/\bre\s*-?\s*buys?\b/i.test(normalized)) hits += 1;
  if (/\bfree\s*-?\s*rolls?\b/i.test(normalized)) hits += 1;
  if (/\btournaments?\b/i.test(normalized)) hits += 1;

  return hits;
}

function extractHtmlPageTitleOrHeading(rawHtml) {
  const html = String(rawHtml || '').slice(0, 120_000);
  if (!html) return '';
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const ogTitleMatch =
    /<meta\b[^>]*?(?:property|name)\s*=\s*["'](?:og:title|og:site_name)["'][^>]*?\bcontent\s*=\s*["']([^"']{2,200})["']/i.exec(
      html
    );
  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  return [
    titleMatch?.[1] ? cleanXmlOrHtmlToPlainText(titleMatch[1]) : '',
    ogTitleMatch?.[1] ? cleanXmlOrHtmlToPlainText(ogTitleMatch[1]) : '',
    h1Match?.[1] ? cleanXmlOrHtmlToPlainText(h1Match[1]) : '',
  ]
    .filter(Boolean)
    .join(' | ');
}

/**
 * Verifies semantic entity-to-domain / page-title overlap so generic words like
 * `"Knights"` in `"Knights of Columbus"` or single shared generic tokens like
 * `"Oasis"` in `"Oasis Poker Club"` vs `oasiscarwash.com` can NEVER hop onto
 * unrelated businesses or sports/media portals, while accepting genuine clubs
 * and city- or poker-floor-corroborated venues.
 */
export function verifyEntityMatchesDiscoveredDomain(
  entityName,
  candidateUrl,
  pageTitleOrOptions = '',
  maybeOptions = {},
  maybeCity = ''
) {
  const rawEntity = decodeBasicHtmlEntities(String(entityName || '')).trim();
  const rawUrl = String(candidateUrl || '').trim();
  if (!rawEntity || !rawUrl || !isSafePublicCrawlUrl(rawUrl)) {
    return false;
  }

  let pageTitle = '';
  let pageText = '';
  let city = '';
  if (pageTitleOrOptions && typeof pageTitleOrOptions === 'object') {
    pageTitle = String(pageTitleOrOptions.pageTitle ?? pageTitleOrOptions.title ?? '');
    pageText = String(pageTitleOrOptions.pageText ?? '');
    if (!pageText && pageTitleOrOptions.html) {
      pageText = extractVisibleTextAndMetaFromHtml(pageTitleOrOptions.html);
    }
    city = String(pageTitleOrOptions.city ?? '');
  } else {
    pageTitle = String(pageTitleOrOptions || '');
    if (typeof maybeOptions === 'string') {
      if (maybeCity) {
        pageText = maybeOptions;
        city = String(maybeCity || '');
      } else {
        city = maybeOptions;
      }
    } else if (maybeOptions && typeof maybeOptions === 'object') {
      city = String(maybeOptions.city ?? '');
      pageText = String(maybeOptions.pageText ?? '');
      if (!pageText && maybeOptions.html) {
        pageText = extractVisibleTextAndMetaFromHtml(maybeOptions.html);
      }
    }
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/\.+$/, '');
  if (!host || !host.includes('.')) return false;

  if (
    hostMatchesDomainList(host, SPORTS_MEDIA_AND_GAMBLING_AFFILIATE_DOMAINS) ||
    hostMatchesDomainList(host, SPORTS_AND_ENTERTAINMENT_PORTAL_DOMAINS) ||
    hostMatchesDomainList(host, NEWS_AND_AGGREGATOR_DOMAINS) ||
    hostMatchesDomainList(host, DIRECTORY_AGGREGATOR_DOMAINS) ||
    hostMatchesDomainList(host, PARKED_OR_OFF_TOPIC_HOSTS) ||
    hostMatchesDomainList(host, BIO_LINK_HUB_DOMAINS) ||
    hostMatchesDomainList(host, SCRAPER_MEGA_COMPETITOR_DOMAINS) ||
    isScraperDisqualifiedDomainOrOrg({ url: rawUrl, domain: host })
  ) {
    return false;
  }

  const splitCamelEntity = rawEntity
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d+)/g, '$1 $2')
    .replace(/(\d+)([a-zA-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/['\u2019]/g, '');

  const rawWords = splitCamelEntity
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (rawWords.length === 0) return false;

  const hostWithoutTld = host.replace(
    /\.(?:com|org|net|us|co|io|biz|info|club|poker|vegas|casino|tv|edu|gov)(?:\.[a-z]{2})?$/i,
    ''
  );
  const domainFlat = hostWithoutTld.replace(/[^a-z0-9]/g, '');
  const titlePlain = decodeBasicHtmlEntities(cleanXmlOrHtmlToPlainText(String(pageTitle || '')))
    .toLowerCase()
    .replace(/['\u2019]/g, '');
  const titleWordsText = titlePlain.replace(/[^a-z0-9]+/g, ' ').trim();
  const titleFlat = titleWordsText.replace(/\s+/g, '');
  const pageTextPlain = pageText
    ? decodeBasicHtmlEntities(cleanXmlOrHtmlToPlainText(pageText)).toLowerCase()
    : '';
  const pageWordsText = pageTextPlain.replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  if (
    /\b(?:nhl|nba|nfl|mlb|mls|hockey|basketball|baseball|stanley\s+cup|super\s+bowl)\b/i.test(
      titleWordsText
    )
  ) {
    return false;
  }

  const tokenMatchesDomainOrTitle = (tok) => {
    if (!tok) return false;
    if (domainFlat.includes(tok)) return true;
    const isShortOrGeneric = tok.length < 5 || GENERIC_SINGLE_TOKEN_VENUE_WORD_SET.has(tok);
    if (titleWordsText) {
      const re = isShortOrGeneric ? new RegExp(`\\b${tok}\\b`) : new RegExp(`\\b${tok}`);
      if (re.test(titleWordsText)) return true;
    }
    if (tok.length >= 5 && !isShortOrGeneric && titleFlat.includes(tok)) return true;
    return false;
  };

  const meaningfulSet = new Set();
  for (const w of rawWords) {
    if (w.length >= 3 && !ENTITY_CONNECTOR_NOISE_WORDS.has(w)) {
      meaningfulSet.add(w);
    }
  }
  if (/\bknights\s+of\s+columbus\b/i.test(rawEntity)) {
    meaningfulSet.add('kofc');
  }
  if (/\belks\s+lodge\b/i.test(rawEntity)) {
    meaningfulSet.add('bpoe');
  }

  const matchedMeaningful = [...meaningfulSet].filter(tokenMatchesDomainOrTitle);
  const PURE_POKER_CATEGORY_WORDS = new Set([
    'poker',
    'card',
    'cards',
    'casino',
    'charity',
    'gaming',
    'tournament',
    'tournaments',
    'series',
    'tour',
    'league',
    'open',
    'event',
  ]);
  const matchedBrandTokens = matchedMeaningful.filter(
    (w) => !PURE_POKER_CATEGORY_WORDS.has(w) && !ENTITY_GENERIC_VENUE_TAIL_WORDS.has(w)
  );
  const hasSharedPokerCategoryWord = matchedMeaningful.some((w) =>
    PURE_POKER_CATEGORY_WORDS.has(w)
  );

  // Check if entity and domain/title share ONLY 1 meaningful token (or 1 generic brand token without poker category)
  // AND that token is in GENERIC_SINGLE_TOKEN_VENUE_WORDS or < 5 chars:
  const singleSharedCandidate =
    matchedMeaningful.length === 1
      ? matchedMeaningful[0]
      : matchedBrandTokens.length === 1 && !hasSharedPokerCategoryWord
        ? matchedBrandTokens[0]
        : null;

  const isCorroboratedByCityOrPokerFloor = () => {
    const cleanCityWords = String(city || '')
      .toLowerCase()
      .replace(/['\u2019]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const cleanCityFlat = cleanCityWords.replace(/\s+/g, '');
    if (cleanCityFlat.length >= 4) {
      if (domainFlat.includes(cleanCityFlat)) return true;
      if (titleWordsText && new RegExp(`\\b${cleanCityWords}\\b`).test(titleWordsText)) {
        return true;
      }
      if (pageWordsText && new RegExp(`\\b${cleanCityWords}\\b`).test(pageWordsText)) {
        return true;
      }
    }
    const pokerHits = countExplicitPokerFloorKeywords(`${pageTitle || ''} ${pageText || ''}`);
    return pokerHits >= 2;
  };

  if (
    singleSharedCandidate &&
    (GENERIC_SINGLE_TOKEN_VENUE_WORD_SET.has(singleSharedCandidate) ||
      singleSharedCandidate.length < 5)
  ) {
    return isCorroboratedByCityOrPokerFloor();
  }

  const distinctiveSet = new Set();
  for (const w of rawWords) {
    if (
      w.length >= 4 &&
      !ENTITY_DOMAIN_GENERIC_STOPWORDS.has(w) &&
      !GENERIC_SINGLE_TOKEN_VENUE_WORD_SET.has(w)
    ) {
      distinctiveSet.add(w);
    }
  }
  if (/\bknights\s+of\s+columbus\b/i.test(rawEntity)) {
    distinctiveSet.add('kofc');
  }
  if (/\belks\s+lodge\b/i.test(rawEntity)) {
    distinctiveSet.add('bpoe');
  }

  const distinctiveTokens = [...distinctiveSet];
  const matchedDistinctive = distinctiveTokens.filter(tokenMatchesDomainOrTitle);
  if (matchedDistinctive.length > 0) {
    if (
      matchedDistinctive.length === 1 &&
      matchedMeaningful.length === 1 &&
      matchedDistinctive[0].length < 5
    ) {
      return isCorroboratedByCityOrPokerFloor();
    }
    return true;
  }

  // Case (b): Multi-token generic/venue words (e.g. "Oasis Poker Club" vs oasisclubpoker.com, or "Knights Card Club")
  if (matchedBrandTokens.length >= 2) {
    return true;
  }

  const meaningfulWords = rawWords.filter((w) => !ENTITY_CONNECTOR_NOISE_WORDS.has(w));
  if (meaningfulWords.length < 2) return false;

  const allPairs = [];
  for (let i = 0; i + 1 < meaningfulWords.length; i += 1) {
    const first = meaningfulWords[i];
    const second = meaningfulWords[i + 1];
    allPairs.push({
      phrase: `${first} ${second}`,
      slug: `${first}${second}`,
      isPureTail:
        ENTITY_GENERIC_VENUE_TAIL_WORDS.has(first) && ENTITY_GENERIC_VENUE_TAIL_WORDS.has(second),
    });
  }

  const brandAnchoredPairs = allPairs.filter((p) => !p.isPureTail);
  const candidatePairs = brandAnchoredPairs.length > 0 ? brandAnchoredPairs : allPairs;

  const hasContiguousTwoWordMatch = candidatePairs.some(
    (p) =>
      (p.slug.length >= 6 && domainFlat.includes(p.slug)) ||
      (titleWordsText && new RegExp(`\\b${p.phrase}\\b`).test(titleWordsText))
  );
  if (!hasContiguousTwoWordMatch) {
    if (matchedMeaningful.length >= 2 && isCorroboratedByCityOrPokerFloor()) {
      return true;
    }
    return false;
  }

  const contextSurface = `${domainFlat} ${parsed.pathname.toLowerCase()} ${titleWordsText} ${pageWordsText}`;
  const hasExplicitPokerOrCharityContext =
    /(?:poker|hold\s*'?em|holdem|omaha|card\s*(?:club|room|house)|cardclub|cardroom|cardhouse|pokerroom|pokerclub|charit(?:y|able)|nonprofit|501c3|fundrais|casino\s*night)/i.test(
      contextSurface
    );

  return hasExplicitPokerOrCharityContext;
}

const APLUS_POKER_ROLE_PREFIXES = Object.freeze([
  'poker',
  'pokerroom',
  'cardroom',
  'td',
  'tournaments',
  'tournament',
  'floor',
  'gm',
  'director',
  'generalmanager',
]);

const DOM_EVIDENCE_POKER_CONTEXT_RE =
  /\b(?:poker|hold\s*['\u2019]?em|holdem|omaha|card\s*(?:room|house|club)|cardroom|cardhouse|cardclub|tournaments?|wait\s*-?\s*lists?|blinds|buy\s*-\s*ins?|rebuys?|freerolls?|millionaire\s+party|charity\s+poker)\b/i;

/**
 * Extracts a `<= 160` char tag-stripped DOM evidence snippet around a scraped email
 * and assigns a deterministic verification confidence tier (`'A+' | 'B' | 'C'`):
 *  - `'A+'`: email registrable root === canonical website root AND (poker-floor context OR `poker@`/`td@`/`tournaments@`/`floor@`/`gm@`/`director@` prefix)
 *  - `'B'`: email registrable root === canonical website root general inbox, OR official registry source
 *  - `'C'`: off-site domain, freemail (`gmail.com`/`yahoo.com`/etc.), or social rescue
 */
export function buildScrapedEmailDomEvidence({
  email = '',
  html = '',
  sourceUrl = '',
  canonicalWebsite = '',
  sourceMethod = '',
  verifiedAt = null,
} = {}) {
  const cleanEmail = String(email || '')
    .trim()
    .replace(/^mailto:/i, '')
    .toLowerCase();
  const [localPart = '', emailDomain = ''] = cleanEmail.split('@');
  const stampIso =
    typeof verifiedAt === 'string' && verifiedAt.trim()
      ? verifiedAt.trim()
      : new Date().toISOString();
  const cleanSourceUrl =
    sanitizeHttpUrl(sourceUrl || canonicalWebsite || '', 500) ||
    String(sourceUrl || canonicalWebsite || '').trim() ||
    null;

  let canonicalRoot = '';
  const rawCanonical = String(canonicalWebsite || '').trim();
  if (rawCanonical) {
    try {
      const u = new URL(/^https?:\/\//i.test(rawCanonical) ? rawCanonical : `https://${rawCanonical}`);
      canonicalRoot = registrableDomainApprox(u.hostname);
    } catch {
      canonicalRoot = '';
    }
  }
  const emailRoot = emailDomain ? registrableDomainApprox(emailDomain) : '';

  const rawHtml = String(html || '').slice(0, 240_000);
  const annotatedHtml = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(
      /<a\b[^>]*?\bhref\s*=\s*["']mailto:([^"'?#\s]+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi,
      (_full, addr, inner) => ` ${inner} (${addr}) `
    );
  const plain = decodeBasicHtmlEntities(annotatedHtml.replace(/<[^>]+>/g, ' '))
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  let snippet = '';
  if (plain && cleanEmail) {
    const lowerPlain = plain.toLowerCase();
    const matchIdx = lowerPlain.indexOf(cleanEmail);
    if (matchIdx >= 0) {
      const padBefore = Math.max(0, Math.floor((156 - cleanEmail.length) / 2));
      const start = Math.max(0, matchIdx - padBefore);
      snippet = plain.slice(start, start + 160).trim();
    } else {
      snippet = plain.slice(0, 160).trim();
    }
  }
  if (!snippet) {
    const methodNote = sourceMethod ? ` via ${String(sourceMethod).trim()}` : '';
    snippet = `Verified contact ${cleanEmail || 'unknown'}${methodNote}`.slice(0, 160).trim();
  }
  if (snippet.length > 160) {
    snippet = snippet.slice(0, 160).trim();
  }

  const normMethod = String(sourceMethod || '').trim().toLowerCase();
  const isFreemail = Boolean(
    emailDomain &&
      (PERSONAL_MAILBOX_DOMAINS.has(emailDomain) ||
        /^(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail|comcast|att|sbcglobal|verizon)\./i.test(
          emailDomain
        ))
  );
  const isSocialRescue = /facebook|instagram|social_rescue|fb_page/i.test(normMethod);
  const isOfficialRegistry = /registry|propublica|990|commission|state_license|official_registry/i.test(
    normMethod
  );
  const sameRootAsCanonical = Boolean(
    canonicalRoot && emailRoot && canonicalRoot === emailRoot && !isFreemail
  );
  const hasAPlusRolePrefix = Boolean(
    localPart && APLUS_POKER_ROLE_PREFIXES.some((prefix) => matchesLocalPrefix(localPart, prefix))
  );
  const hasPokerFloorContext = Boolean(
    DOM_EVIDENCE_POKER_CONTEXT_RE.test(snippet) || DOM_EVIDENCE_POKER_CONTEXT_RE.test(plain)
  );

  let confidenceTier = 'C';
  if (isFreemail || (isSocialRescue && !sameRootAsCanonical)) {
    confidenceTier = 'C';
  } else if (sameRootAsCanonical) {
    confidenceTier = hasAPlusRolePrefix || hasPokerFloorContext ? 'A+' : 'B';
  } else if (isOfficialRegistry && !isFreemail) {
    confidenceTier = 'B';
  } else {
    confidenceTier = 'C';
  }

  return {
    snippet,
    sourceUrl: cleanSourceUrl,
    confidenceTier,
    verifiedAt: stampIso,
  };
}

const PERMANENTLY_CLOSED_VENUE_RE =
  /\b(?:permanently\s+closed|closed\s+permanently|has\s+closed\s+its\s+doors|closed\s+our\s+doors\s+permanently|out\s+of\s+business|ceased\s+operations|no\s+longer\s+in\s+business|closed\s+for\s+good)\b/i;

const PARKED_SALE_BANNER_RE =
  /\b(?:this\s+domain\s+is\s+for\s+sale|domain\s+is\s+for\s+sale|buy\s+this\s+domain|inquire\s+about\s+this\s+domain|domain\s+for\s+sale|parked\s+domain|sedoparking|hugedomains\.com|afternic\.com)\b/i;

/**
 * Self-Healing Directory Hygiene classifier (`classifyVenueDirectoryHygiene`):
 * Detects permanently closed rooms, parked/for-sale domains, HTTP 410 Gone,
 * and dead/sinkhole MX domains so stale directory entries never enter active outreach.
 */
export function classifyVenueDirectoryHygiene({
  httpStatus = null,
  html = '',
  title = '',
  mxReason = '',
} = {}) {
  const rawHtml = String(html || '');
  const visibleHtml = rawHtml ? extractVisibleTextAndMetaFromHtml(rawHtml) : '';
  const cleanTitle = decodeBasicHtmlEntities(cleanXmlOrHtmlToPlainText(String(title || '')));
  const combinedText = `${cleanTitle} ${visibleHtml}`.trim();
  const cleanMx = String(mxReason || '').trim().toLowerCase();
  const statusNum =
    httpStatus !== null && httpStatus !== undefined && httpStatus !== ''
      ? Number(httpStatus)
      : null;

  if (PERMANENTLY_CLOSED_VENUE_RE.test(combinedText)) {
    return {
      status: 'permanently_closed',
      excludeFromOutreach: true,
      reason: 'venue_permanently_closed_notice',
    };
  }

  if (
    cleanMx === 'parked_or_sinkhole_mx' ||
    PARKED_SALE_BANNER_RE.test(combinedText) ||
    (rawHtml && PARKED_OR_FOR_SALE_DOMAIN_RE.test(rawHtml))
  ) {
    return {
      status: 'suspect_parked',
      excludeFromOutreach: true,
      reason:
        cleanMx === 'parked_or_sinkhole_mx'
          ? 'parked_or_sinkhole_mx'
          : 'parked_domain_for_sale_banner',
    };
  }

  if (statusNum === 410) {
    return {
      status: 'dead_domain',
      excludeFromOutreach: true,
      reason: 'http_410_gone',
    };
  }

  if (
    cleanMx === 'no_mx_records' ||
    cleanMx === 'no_mx_or_a' ||
    cleanMx === 'nxdomain' ||
    cleanMx === 'null_mx' ||
    cleanMx === 'rfc7505_null_mx'
  ) {
    return {
      status: 'dead_domain',
      excludeFromOutreach: true,
      reason: cleanMx,
    };
  }

  return {
    status: 'active',
    excludeFromOutreach: false,
    reason: 'active',
  };
}

const COMPETITOR_OUTAGE_TEXT_RE =
  /\b(?:(?:bravo(?:\s+poker(?:\s+live)?)?|pokeratlas|poker\s+atlas|live\s+waitlist|waitlist\s+(?:app|feed|board))\s+(?:is\s+)?(?:currently\s+|temporarily\s+)?(?:down|offline|outage|unavailable|not\s+updating)|waitlist\s+feed\s+(?:stale|offline|down)|call\s+(?:the\s+)?(?:room|poker\s+desk|brush)\s+for\s+(?:live\s+)?waitlist)\b/i;

/**
 * Event-Triggered Peak Floor Crunch & Competitor Outage Radar (`detectPeakFloorCrunchSignal`):
 * Identifies time-critical operational triggers (`competitor_outage`, `series_gtd`,
 * `bbj_milestone`, `room_opening`, or `none`), returning `priorityBoost` and an
 * authentic operator `hookLine` (zero em-dashes).
 */
export function detectPeakFloorCrunchSignal({
  venue = null,
  upcomingSeriesCount = 0,
  maxGuaranteeDollars = 0,
  feedStaleHours = 0,
  competitorSystem = '',
  pageText = '',
} = {}) {
  const venueName = String(venue?.name || venue?.organization_name || '')
    .replace(/[\u2013\u2014]/g, '-')
    .trim();
  const roomRef = venueName || 'your poker floor';
  const cleanText = decodeBasicHtmlEntities(String(pageText || ''))
    .replace(/[\u2013\u2014]/g, '-')
    .trim();
  const cleanComp = String(competitorSystem || venue?.competitor_system || '').trim();
  const staleHoursNum = Number(feedStaleHours ?? venue?.feed_stale_hours ?? 0) || 0;

  // 1. Competitor waitlist feed stale >= 24h or explicit outage notice -> +20 priority
  if (staleHoursNum >= 24 || COMPETITOR_OUTAGE_TEXT_RE.test(cleanText)) {
    const compLabel = cleanComp
      ? `${cleanComp} waitlist feed`
      : /\bpokeratlas|poker\s+atlas\b/i.test(cleanText)
        ? 'PokerAtlas waitlist feed'
        : /\bbravo\b/i.test(cleanText)
          ? 'Bravo waitlist feed'
          : 'live waitlist feed';
    return {
      trigger: 'competitor_outage',
      priorityBoost: 20,
      hookLine: `When a ${compLabel} goes stale or internet connectivity drops mid-shift at ${roomRef}, Club Commander's 4-Hour LAN Offline Continuity Relay keeps your floor waitlist, seat calls, and Smart TV blind clocks running uninterrupted.`,
    };
  }

  // 2. Upcoming $25,000+ GTD series (especially 21-45d pre-series crunch) -> +15 priority
  let parsedTextGtd = 0;
  const gtdDollarMatch = /\$\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{5,7})\s*\+?\s*(?:gtd|guaranteed)/i.exec(
    cleanText
  );
  if (gtdDollarMatch) {
    parsedTextGtd = Number(gtdDollarMatch[1].replace(/,/g, '')) || 0;
  } else {
    const gtdKMatch = /\$\s*([2-9][0-9]|[1-9][0-9]{2,3})\s*k\s*\+?\s*(?:gtd|guaranteed)/i.exec(
      cleanText
    );
    if (gtdKMatch) parsedTextGtd = (Number(gtdKMatch[1]) || 0) * 1000;
  }
  const effectiveGtd = Math.max(
    Number(maxGuaranteeDollars ?? venue?.max_guarantee_dollars ?? 0) || 0,
    parsedTextGtd
  );
  const seriesCount = Math.max(
    Number(upcomingSeriesCount ?? venue?.upcoming_series_count ?? 0) || 0,
    effectiveGtd >= 25000 ? 1 : 0
  );
  if (effectiveGtd >= 25000 && seriesCount >= 1) {
    const gtdLabel = `$${Math.round(effectiveGtd).toLocaleString('en-US')}+ GTD`;
    return {
      trigger: 'series_gtd',
      priorityBoost: 15,
      hookLine: `Ahead of the ${gtdLabel} tournament series crunch at ${roomRef}, syncing multi-table Smart TV blind clocks and mobile registration waitlists keeps late-reg players moving smoothly without cage bottlenecks.`,
    };
  }

  // 3. Bad Beat Jackpot milestone surge -> +12 priority
  const venueBbj = Number(venue?.bbjAmountDollars ?? venue?.bad_beat_jackpot ?? 0) || 0;
  const textHasBbjMilestone =
    /\b(?:bad\s+beat\s+jackpot|bbj)\b[^.!?\n]{0,60}\$\s*(?:[2-9][0-9]|[1-9][0-9]{2,3})(?:,[0-9]{3}|\s*k\b)/i.test(
      cleanText
    ) ||
    /\$\s*(?:[2-9][0-9]|[1-9][0-9]{2,3})(?:,[0-9]{3}|\s*k\b)[^.!?\n]{0,40}\b(?:bad\s+beat\s+jackpot|bbj)\b/i.test(
      cleanText
    );
  if (venueBbj >= 25000 || textHasBbjMilestone) {
    return {
      trigger: 'bbj_milestone',
      priorityBoost: 12,
      hookLine: `When a major Bad Beat Jackpot milestone packs cash waitlists at ${roomRef}, live mobile waitlist tracking and instant SMS seat alerts cut walkaways at the door.`,
    };
  }

  // 4. New poker room grand opening / soft opening -> +14 priority
  if (
    /\b(?:grand\s+opening|now\s+open|opening\s+soon|soft\s+opening|newly\s+opened\s+(?:poker|card)\s+(?:room|house|club))\b/i.test(
      cleanText
    )
  ) {
    return {
      trigger: 'room_opening',
      priorityBoost: 14,
      hookLine: `Launching ${roomRef} with mobile waitlist visibility, QR player check-ins, and synchronized Smart TV tournament clocks gives players a seamless floor experience from day one.`,
    };
  }

  return {
    trigger: 'none',
    priorityBoost: 0,
    hookLine: '',
  };
}

const OFF_TOPIC_ENTERTAINMENT_OR_RETAIL_RE =
  /\b(?:movie\s+theat(?:er|re)s?|showtimes?|imax|cinemas?|box\s+office|now\s+playing\s+movies|popcorn|movie\s+tickets?|film\s+ratings?|orthodontics|dental\s+clinic|auto\s+body|collision\s+repair|plumbing|hvac|womens?\s+apparel|mattress\s+store|pet\s+grooming)\b/i;

function extractVisibleTextAndMetaFromHtml(rawHtml) {
  const html = String(rawHtml || '').slice(0, 240_000);
  if (!html) return '';
  const metaChunks = [];
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (titleMatch && titleMatch[1]) {
    metaChunks.push(cleanXmlOrHtmlToPlainText(titleMatch[1]));
  }
  const metaRe =
    /<meta\b[^>]*?(?:name|property)\s*=\s*["'](?:description|og:title|og:description|og:site_name|keywords)["'][^>]*?\bcontent\s*=\s*["']([^"']{1,400})["']/gi;
  let mm;
  while ((mm = metaRe.exec(html)) !== null && metaChunks.length < 10) {
    metaChunks.push(mm[1]);
  }
  const ldRe = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  while ((mm = ldRe.exec(html)) !== null && metaChunks.length < 14) {
    const ldText = String(mm[1] || '').slice(0, 12_000);
    const ldFieldsRe = /"(?:name|description|@type)"\s*:\s*"([^"]{2,300})"/gi;
    let fm;
    while ((fm = ldFieldsRe.exec(ldText)) !== null) {
      metaChunks.push(fm[1]);
    }
  }
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeBasicHtmlEntities(`${metaChunks.join(' ')} ${stripped}`)
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects corrupted, dead/parked, or off-topic `poker_venues.website` pages
 * (e.g. `harkins.com` movie theaters, `hugedomains` / `sedo` / `afternic` /
 * `godaddy` parked domain landers, or recycled domains belonging to unrelated businesses).
 */
export function isLikelyValidPokerVenueHomepage(html, url = '', venueName = '') {
  const rawHtml = String(html || '');
  if (!rawHtml.trim()) return false;

  let host = '';
  try {
    host = url ? new URL(String(url).trim()).hostname.toLowerCase() : '';
  } catch {
    host = '';
  }

  if (host && hostMatchesDomainList(host, PARKED_OR_OFF_TOPIC_HOSTS)) {
    return false;
  }
  if (PARKED_OR_FOR_SALE_DOMAIN_RE.test(rawHtml)) {
    return false;
  }

  if (rawHtml.trim().length <= 400) {
    return true;
  }

  const visibleText = extractVisibleTextAndMetaFromHtml(rawHtml);
  if (POKER_VENUE_HOMEPAGE_SIGNAL_RE.test(visibleText)) {
    return true;
  }

  // Zero poker/card-room/casino/gaming/club/lodge signals on a >400-char page:
  // reject when matching off-topic entertainment/retail signals OR lacking distinctive venue-name tokens.
  if (OFF_TOPIC_ENTERTAINMENT_OR_RETAIL_RE.test(visibleText)) {
    return false;
  }

  const tokens = extractDistinctiveVenueTokens(venueName);
  if (tokens.length === 0) {
    return false;
  }
  const visibleLower = visibleText.toLowerCase();
  const hasDistinctiveTokenInPage = tokens.some((tok) => visibleLower.includes(tok));
  return hasDistinctiveTokenInPage;
}

const NONPROFIT_OR_POKER_PAGE_SIGNAL_RE =
  /(?:501\s*\(\s*c\s*\)\s*\(\s*(?:3|4|7|8|10|19)\s*\)|\b(?:501c3|501c|nonprofit|non-profit|not-for-profit|charity|charitable|foundation|donate|donations?|rotary|elks|knights\s+of\s+columbus|veterans?|vfw|american\s+legion|lions\s+club|fraternal|fundrais(?:er|ing)|gala|poker|casino\s+night|monte\s+carlo|millionaire\s+party|hold\s*'?em|holdem)\b)/i;

const UNAMBIGUOUS_CHARITY_OR_POKER_OVERRIDE_RE =
  /(?:501\s*\(\s*c\s*\)\s*\(\s*(?:3|4|7|8|10|19)\s*\)|\b(?:501c3|nonprofit|non-profit|not-for-profit|charity|charitable|donate|donations?|rotary\s+(?:club|international|foundation)|elks\s+lodge|knights\s+of\s+columbus|vfw|american\s+legion|lions\s+club|fundrais(?:er|ing)|poker|casino\s+night|monte\s+carlo|millionaire\s+party|hold\s*'?em|holdem)\b)/i;

const INDUSTRIAL_COMMERCIAL_B2B_NOISE_RE =
  /\b(?:manufacturing|cnc\s+machining|machining|industrial|valves?|foundry|metal\s+stamping|injection\s+molding|plumbing|hvac|auto\s+body|collision\s+repair|concrete\s+foundation|foundation\s+repair)\b/i;

/**
 * Semantic verification for ProPublica & web/news hops so fraternal/nonprofit
 * names like `"Trumbull Rotary Foundation"` can NEVER match industrial sites
 * like `trumbull-mfg.com` ("rotary valves / manufacturing").
 */
export function hasNonprofitOrPokerPageSignals(html, _orgName = '') {
  const visible = extractVisibleTextAndMetaFromHtml(html);
  if (!visible) return false;

  // Neutralize industrial collocations like "rotary valves" or "concrete foundation"
  const sanitized = visible
    .replace(
      /\brotary\s+(?:valves?|actuators?|switches?|pumps?|encoders?|cutters?|tools?|drills?|kilns?|press(?:es)?|machines?|machining)\b/gi,
      ' '
    )
    .replace(/\b(?:concrete|slab|basement|structural)\s+foundations?\b/gi, ' ')
    .replace(/\bfoundation\s+(?:repair|waterproofing|crack|drilling)\b/gi, ' ');

  if (INDUSTRIAL_COMMERCIAL_B2B_NOISE_RE.test(visible)) {
    return UNAMBIGUOUS_CHARITY_OR_POKER_OVERRIDE_RE.test(sanitized);
  }

  return NONPROFIT_OR_POKER_PAGE_SIGNAL_RE.test(sanitized);
}

// A website builder's own account in a template footer, or a reference site's
// account, is never the account of the business whose page carries it.
const NOT_THE_BUSINESS_SOCIAL_HANDLES = new Set([
  'wix', 'wixcom', 'squarespace', 'wordpress', 'wordpressdotcom', 'wordpresscom', 'shopify',
  'godaddy', 'weebly', 'webflow', 'duda', 'facebook', 'meta', 'instagram', 'msftissues',
  'microsoft', 'cupcambridgedictionary', 'cambridgewords', 'merriamwebster', 'cardgamesio',
]);

function isNotTheBusinessSocialHandle(handle) {
  return NOT_THE_BUSINESS_SOCIAL_HANDLES.has(String(handle || '').toLowerCase().replace(/[^a-z0-9]/g, ''));
}

const ANOTHER_DESK_RE =
  /\b(?:spa|salon|golf|pro shop|weddings?|hotel reservations?|rv park|careers|employment)\b/i;

/**
 * True when an address on a different domain is only ever printed beside another
 * desk's name ("Contact the Spa"), so it is not the poker room's address.
 */
export function isPrintedOnlyForAnotherDesk(html, email, siteUrl = '', organizationName = '') {
  const address = String(email || '').trim().toLowerCase();
  const domain = address.split('@')[1] || '';
  if (!domain || ANOTHER_DESK_RE.test(organizationName)) return false;
  let host = '';
  try {
    host = new URL(siteUrl).hostname;
  } catch {
    return false;
  }
  if (registrableDomainApprox(host) === registrableDomainApprox(domain)) return false;
  const source = String(html || '');
  const lower = source.toLowerCase();
  const text = (part) => part.replace(/^[^<]*>/, ' ').replace(/<[^>]*>?/g, ' ').replace(/\s+/g, ' ');
  let seen = 0;
  for (let at = lower.indexOf(address); at !== -1 && seen < 20; at = lower.indexOf(address, at + 1)) {
    seen += 1;
    const before = text(source.slice(Math.max(0, at - 400), at)).slice(-60);
    const after = text(source.slice(at + address.length, at + address.length + 200)).slice(0, 40);
    const around = `${before} ${after}`;
    if (/poker|card ?room/i.test(around) || !ANOTHER_DESK_RE.test(around)) return false;
  }
  return seen > 0;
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
    if (isNotTheBusinessSocialHandle(segments[0])) return null;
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
    if (isNotTheBusinessSocialHandle(first)) return null;
    return `https://www.instagram.com/${first}`;
  } catch {
    return null;
  }
}

/**
 * Extracts ranked verified outreach emails, US E.164 phone number, city/state,
 * social profile links (`facebookUrl`, `instagramUrl`), `contactFormUrl`,
 * same-site tournament `.pdf` links (`pdfUrls`), and internal `/contact` or
 * `/poker` subpage URLs from an organization HTML page (including SPA
 * `__NEXT_DATA__` / inline `<script>` JSON blobs with `\u0040` / `\x40` escapes).
 */
export function extractContactsFromOrgHtml(rawHtml, pageUrl = '', { organizationName = '' } = {}) {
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
      pdfUrls: [],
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
    const clean = decodeJsonEscapedText(String(rawCandidate || ''))
      .trim()
      .replace(/^mailto:/i, '')
      .split(/[?#]/)[0]
      .replace(/^[<('"[\s]+|[>)'"\],\s.;:]+$/g, '')
      .toLowerCase();
    if (!isEligibleScrapedOutreachEmail(clean, { pageHost, sourceMethod })) return;
    if (
      parsedPage &&
      !isAttributableOutreachEmail(clean, {
        websiteUrl: parsedPage.href,
        organizationName,
        sourceMethod,
      })
    ) {
      return;
    }
    const nextScore = scoreCandidateEmail(clean, { pageHost, sourceMethod });
    const prev = candidateScores.get(clean);
    if (!prev || nextScore > prev.score) {
      candidateScores.set(clean, { email: clean, score: nextScore, sourceMethod });
    }
  };

  // 1. mailto: links (including JSON-escaped mailto hrefs inside SPA payloads)
  const decodedHtml = decodeJsonEscapedText(decodeBasicHtmlEntities(html));
  const mailtoRe = /mailto:([^"'\s>?#\\]{5,160})/gi;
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

  // 3. JSON-LD Schema.org + SPA `__NEXT_DATA__` / inline `<script>` JSON blobs
  let jsonLdPhone = null;
  let jsonLdCity = null;
  let jsonLdState = null;
  let facebookUrl = null;
  let instagramUrl = null;
  const scriptBlockRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let scriptCount = 0;
  while ((m = scriptBlockRe.exec(html)) !== null && scriptCount < 40) {
    scriptCount += 1;
    const attrs = String(m[1] || '');
    const rawBlock = String(m[2] || '').trim();
    if (!rawBlock || rawBlock.length > 150_000) continue;
    const isJsonLd = /application\/ld\+json/i.test(attrs);
    const block = decodeJsonEscapedText(decodeBasicHtmlEntities(rawBlock));

    const explicitJsonEmailRe =
      /"(?:email|contactEmail|contact_email|pokerEmail|tournamentEmail|infoEmail|supportEmail|businessEmail|organizerEmail)"\s*:\s*"([^"\s]{5,160})"/gi;
    let em;
    while ((em = explicitJsonEmailRe.exec(block)) !== null) {
      recordCandidate(em[1], isJsonLd ? 'jsonld' : 'json_script');
    }

    if (!isJsonLd && parsedPage) {
      const quotedEmailRe =
        /"([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{3,120}\.[a-zA-Z]{2,10})"/g;
      let qm;
      let qCount = 0;
      while ((qm = quotedEmailRe.exec(block)) !== null && qCount < 30) {
        qCount += 1;
        recordCandidate(qm[1], 'json_script');
      }
    }

    if (isJsonLd || /__NEXT_DATA__|application\/json/i.test(attrs)) {
      if (!jsonLdPhone) {
        const telMatch = /"(?:telephone|phone|contactPhone)"\s*:\s*"([^"]{7,32})"/i.exec(block);
        if (telMatch) jsonLdPhone = firstBusinessPhone([telMatch[1]]);
      }
      if (!jsonLdCity) {
        const cityMatch = /"addressLocality"\s*:\s*"([^"]{2,60})"/i.exec(block);
        if (cityMatch) jsonLdCity = cityMatch[1].trim();
      }
      if (!jsonLdState) {
        const regionMatch = /"addressRegion"\s*:\s*"([^"]{2,32})"/i.exec(block);
        if (regionMatch) jsonLdState = normalizeUsStateCode(regionMatch[1]);
      }
      const ldSocialRe =
        /"https?:\/\/(?:www\.|m\.)?(?:facebook\.com|fb\.com|instagram\.com)\/[^"\s]{2,180}"/gi;
      let sm;
      while ((sm = ldSocialRe.exec(block)) !== null) {
        const rawSoc = sm[0].slice(1, -1);
        if (!facebookUrl) facebookUrl = normalizePublicFacebookUrl(rawSoc);
        if (!instagramUrl) instagramUrl = normalizePublicInstagramUrl(rawSoc);
      }
    }
  }

  // 4. Visible plain text emails (including light `[at]` / `(at)` deobfuscation) & phones
  const htmlNoScriptsOrComments = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const strippedText = decodeJsonEscapedText(
    decodeBasicHtmlEntities(htmlNoScriptsOrComments.replace(/<[^>]+>/g, ' '))
  )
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

  for (const email of [...candidateScores.keys()]) {
    if (isPrintedOnlyForAnotherDesk(decodedHtml, email, pageUrl, organizationName)) candidateScores.delete(email);
  }

  // Phone extraction (`tel:` links first, then visible US phone)
  let phoneE164 = jsonLdPhone;
  if (!phoneE164) {
    phoneE164 = firstBusinessPhone(
      Array.from(decodedHtml.matchAll(/href\s*=\s*["']\s*tel:([^"'\s>]{7,28})/gi), (m) => m[1]).slice(0, 10)
    );
  }
  if (!phoneE164) {
    phoneE164 = firstBusinessPhone(
      Array.from(
        strippedText.matchAll(/(?:\+1[\s.-]?)?\(?\b([2-9]\d{2})\)?[\s.-](\d{3})[\s.-](\d{4})\b/g),
        (m) => (m[1] === '555' ? '' : `${m[1]}${m[2]}${m[3]}`)
      ).slice(0, 10)
    );
  }

  // Geo fallback
  const geo = extractGeoFromPokerText(strippedText.slice(0, 4000));
  const city = jsonLdCity || geo?.city || null;
  const state = jsonLdState || geo?.state || null;

  // 5. Discover social links, same-host subpages, tournament/structure `.pdf` links, AND external organizer links
  const rawSubpages = [];
  const rawPdfUrls = [];
  const outboundOrgUrls = [];
  const seenSub = new Set();
  const seenPdf = new Set();
  const seenExt = new Set();
  const linkRe = /<a\b[^>]*?\bhref\s*=\s*["']([^"'#\s]{2,400})["']/gi;
  let linkCount = 0;
  while ((m = linkRe.exec(html)) !== null && linkCount < 220) {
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
    if (
      !facebookUrl &&
      (targetHost === 'facebook.com' ||
        targetHost.endsWith('.facebook.com') ||
        targetHost === 'fb.com')
    ) {
      facebookUrl = normalizePublicFacebookUrl(resolved);
      continue;
    }
    if (
      !instagramUrl &&
      (targetHost === 'instagram.com' || targetHost.endsWith('.instagram.com'))
    ) {
      instagramUrl = normalizePublicInstagramUrl(resolved);
      continue;
    }

    if (!isSafePublicCrawlUrl(resolved.href)) continue;

    const isSameOrgDomain =
      parsedPage &&
      (targetHost === pageHost ||
        registrableDomainApprox(targetHost) === registrableDomainApprox(pageHost));

    if (isSameOrgDomain && TOURNAMENT_PDF_LINK_RE.test(resolved.pathname)) {
      if (!seenPdf.has(resolved.href) && rawPdfUrls.length < 6) {
        seenPdf.add(resolved.href);
        rawPdfUrls.push(resolved.href);
      }
      continue;
    }

    if (ASSET_EXTENSION_RE.test(resolved.pathname)) continue;

    if (isSameOrgDomain) {
      if (
        resolved.href !== parsedPage.href &&
        CONTACT_SUBPAGE_PATH_RE.test(resolved.pathname) &&
        !seenSub.has(resolved.href) &&
        rawSubpages.length < 10
      ) {
        seenSub.add(resolved.href);
        rawSubpages.push(resolved.href);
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

  const subpagePriority = (u) => {
    try {
      const p = new URL(u).pathname.toLowerCase();
      if (/\/contact(?:[-_]us)?(?:\/|\.html?|$)/.test(p)) return 0;
      if (/\/(?:poker(?:[-_]room)?|tournaments?)(?:\/|\.html?|$)/.test(p)) return 1;
      if (/\/(?:about(?:[-_]us)?|memberships?|private[-_]events?|events?)(?:\/|\.html?|$)/.test(p))
        return 2;
      if (/\/(?:careers?|jobs?)(?:\/|\.html?|$)/.test(p)) return 3;
      if (/\/(?:privacy(?:[-_]policy)?|terms)(?:\/|\.html?|$)/.test(p)) return 4;
      return 5;
    } catch {
      return 6;
    }
  };

  const contactSubpages = [...rawSubpages]
    .sort((a, b) => subpagePriority(a) - subpagePriority(b))
    .slice(0, 6);

  const pdfUrls = [...rawPdfUrls]
    .sort((a, b) => {
      const aHint = TOURNAMENT_PDF_HINT_RE.test(a) ? 0 : 1;
      const bHint = TOURNAMENT_PDF_HINT_RE.test(b) ? 0 : 1;
      return aHint - bHint;
    })
    .slice(0, 4);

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
    pdfUrls,
    outboundOrgUrls,
  };
}

const MAX_PDF_SCAN_BYTES = 524_288;

function makePdfEmailArrayResult(emails, { ok = true, error = null } = {}) {
  const arr = [...emails];
  Object.defineProperties(arr, {
    emails: { value: arr, enumerable: false },
    primaryEmail: { value: arr[0] || null, enumerable: false },
    ok: { value: Boolean(ok), enumerable: false },
    error: { value: error, enumerable: false },
  });
  return arr;
}

function extractTextCandidatesFromPdfBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return '';
  const capped = bytes.length > MAX_PDF_SCAN_BYTES ? bytes.subarray(0, MAX_PDF_SCAN_BYTES) : bytes;
  const chunks = [];

  const scanByteBuffer = (buf) => {
    // 1. Printable ASCII pass
    let ascii = '';
    for (let i = 0; i < buf.length; i += 1) {
      const b = buf[i];
      ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ';
    }
    // Unescape PDF URI `#40` -> `@`, parenthesized escapes, and join PDF `TJ` kerning runs `[(p) -15 (oker@club.com)]`
    const normalizedAscii = decodeJsonEscapedText(decodeBasicHtmlEntities(ascii))
      .replace(/#40/g, '@')
      .replace(/#2[eE]/g, '.')
      .replace(/\\([()])/g, '$1')
      .replace(/\)\s*-?\d+(?:\.\d+)?\s*\(/g, '')
      .replace(/\)\s*\(/g, '');
    chunks.push(normalizedAscii);

    // 2. UTF-16 null-byte stripped pass (handles UTF-16BE and UTF-16LE embedded strings)
    let utf16Stripped = '';
    for (let i = 0; i < buf.length; i += 1) {
      const b = buf[i];
      if (b === 0) continue;
      utf16Stripped += b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ';
    }
    chunks.push(decodeJsonEscapedText(decodeBasicHtmlEntities(utf16Stripped)));
  };

  scanByteBuffer(capped);

  // 3. Bounded FlateDecode stream decompression for compressed structure/schedule PDFs
  try {
    const latin1 = Buffer.from(capped).toString('latin1');
    const streamRe = /stream\r?\n([\s\S]{8,262144}?)\r?\nendstream/g;
    let sm;
    let decompressedCount = 0;
    while ((sm = streamRe.exec(latin1)) !== null && decompressedCount < 4) {
      const rawChunk = Buffer.from(sm[1], 'latin1');
      let inflated = null;
      for (const fn of [inflateSync, unzipSync, inflateRawSync]) {
        try {
          inflated = fn(rawChunk, { maxOutputLength: 262_144 });
          if (inflated && inflated.length > 0) break;
        } catch {
          /* not a valid zlib/deflate stream */
        }
      }
      if (inflated && inflated.length > 0) {
        decompressedCount += 1;
        scanByteBuffer(
          new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength)
        );
      }
    }
  } catch {
    /* non-fatal stream scan */
  }

  return chunks.join(' ');
}

/**
 * Fetches up to the first `524288` bytes (512 KB) of a public tournament/schedule
 * `.pdf` URL, scans printable ASCII, UTF-16-stripped, and bounded Flate streams
 * for email tokens, and returns ONLY emails passing `isAttributableOutreachEmail`
 * with `sourceMethod: 'pdf_structure'`.
 */
export async function extractAttributableEmailsFromPdfUrl(
  pdfUrl,
  {
    websiteUrl = '',
    organizationName = '',
    fetchImpl = globalThis.fetch,
    timeoutMs = 3500,
  } = {}
) {
  if (typeof fetchImpl !== 'function' || !isSafePublicCrawlUrl(pdfUrl)) {
    return makePdfEmailArrayResult([], { ok: false, error: 'unsafe_or_invalid_pdf_url' });
  }

  const effectiveWebsiteUrl =
    websiteUrl && isSafePublicCrawlUrl(websiteUrl) && !isNewsOrAggregatorUrl(websiteUrl)
      ? websiteUrl
      : !isNewsOrAggregatorUrl(pdfUrl)
        ? pdfUrl
        : '';
  if (!effectiveWebsiteUrl) {
    return makePdfEmailArrayResult([], { ok: false, error: 'missing_attributable_website_url' });
  }

  let currentUrl = String(pdfUrl).trim();
  let pdfBytes = null;

  for (let hop = 0; hop <= 3; hop += 1) {
    if (!isSafePublicCrawlUrl(currentUrl)) {
      return makePdfEmailArrayResult([], { ok: false, error: 'blocked_redirect_host' });
    }
    let resp;
    try {
      resp = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'application/pdf,application/octet-stream,*/*;q=0.8',
          Range: `bytes=0-${MAX_PDF_SCAN_BYTES - 1}`,
          'User-Agent': CRAWLER_USER_AGENT,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      return makePdfEmailArrayResult([], {
        ok: false,
        error: String(err?.name || err?.message || 'pdf_fetch_failed').slice(0, 80),
      });
    }

    const status = Number(resp?.status || 0);
    if (status >= 300 && status < 400) {
      const loc = resp?.headers?.get?.('location') || '';
      if (!loc) return makePdfEmailArrayResult([], { ok: false, error: 'empty_redirect' });
      try {
        currentUrl = new URL(loc, currentUrl).href;
      } catch {
        return makePdfEmailArrayResult([], { ok: false, error: 'bad_redirect_url' });
      }
      continue;
    }

    if (!resp?.ok && status !== 206) {
      return makePdfEmailArrayResult([], { ok: false, error: `http_${status}` });
    }

    try {
      if (resp?.body && typeof resp.body.getReader === 'function') {
        const reader = resp.body.getReader();
        const parts = [];
        let total = 0;
        while (total < MAX_PDF_SCAN_BYTES) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
          const remaining = MAX_PDF_SCAN_BYTES - total;
          parts.push(chunk.length > remaining ? chunk.subarray(0, remaining) : chunk);
          total += Math.min(chunk.length, remaining);
          if (total >= MAX_PDF_SCAN_BYTES) {
            await Promise.resolve(reader.cancel()).catch(() => null);
            break;
          }
        }
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const p of parts) {
          merged.set(p, offset);
          offset += p.length;
        }
        pdfBytes = merged;
      } else if (typeof resp.arrayBuffer === 'function') {
        const ab = await resp.arrayBuffer();
        const u8 = new Uint8Array(ab);
        pdfBytes = u8.length > MAX_PDF_SCAN_BYTES ? u8.subarray(0, MAX_PDF_SCAN_BYTES) : u8;
      } else if (typeof resp.text === 'function') {
        const txt = await resp.text();
        pdfBytes = new Uint8Array(Buffer.from(String(txt || '').slice(0, MAX_PDF_SCAN_BYTES), 'latin1'));
      }
    } catch {
      return makePdfEmailArrayResult([], { ok: false, error: 'pdf_body_read_failed' });
    }
    break;
  }

  if (!pdfBytes || pdfBytes.length === 0) {
    return makePdfEmailArrayResult([], { ok: false, error: 'empty_pdf_body' });
  }

  let siteHost = '';
  try {
    siteHost = new URL(effectiveWebsiteUrl).hostname.toLowerCase();
  } catch {
    siteHost = '';
  }

  const combinedText = extractTextCandidatesFromPdfBytes(pdfBytes);
  const emailRe = /\b([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{3,120}\.[a-zA-Z]{2,10})\b/g;
  const scored = new Map();
  let em;
  let matchCount = 0;
  while ((em = emailRe.exec(combinedText)) !== null && matchCount < 80) {
    matchCount += 1;
    const clean = em[1].trim().toLowerCase();
    if (
      !isAttributableOutreachEmail(clean, {
        websiteUrl: effectiveWebsiteUrl,
        organizationName,
        sourceMethod: 'pdf_structure',
      })
    ) {
      continue;
    }
    const score = scoreCandidateEmail(clean, { pageHost: siteHost, sourceMethod: 'pdf_structure' });
    const prev = scored.get(clean);
    if (!prev || score > prev.score) {
      scored.set(clean, { email: clean, score });
    }
  }

  const ranked = [...scored.values()].sort((a, b) => b.score - a.score).map((x) => x.email);
  return makePdfEmailArrayResult(ranked, { ok: true });
}

/**
 * Secondary Public Facebook Page Contact Rescue (`#6`).
 * When a venue's primary website crawl yields `0` attributable emails and a
 * `facebook.com/<slug>` URL is known, performs a bounded public fetch, decodes
 * HTML entities & JSON `\u0040` escapes, and rescues ONLY emails passing
 * `isAttributableOutreachEmail(..., { websiteUrl: venueWebsiteUrl, organizationName: venueName, sourceMethod: 'facebook_page_rescue' })`.
 */
export async function rescueVenueContactFromPublicFacebookPage(
  facebookUrl,
  {
    venueWebsiteUrl = '',
    venueName = '',
    fetchImpl = globalThis.fetch,
    timeoutMs = 3000,
  } = {}
) {
  const normalizedFbUrl = normalizePublicFacebookUrl(facebookUrl);
  if (!normalizedFbUrl || !isSafePublicCrawlUrl(normalizedFbUrl)) {
    return {
      ok: false,
      facebookUrl: null,
      finalUrl: null,
      emails: [],
      primaryEmail: null,
      email: null,
      alternateEmails: [],
      sourceMethod: 'facebook_page_rescue',
      error: 'invalid_facebook_page_url',
    };
  }

  let venueHost = '';
  try {
    const parsedVenue = new URL(String(venueWebsiteUrl || '').trim());
    if (
      !isSafePublicCrawlUrl(parsedVenue.href) ||
      isNewsOrAggregatorUrl(parsedVenue.href)
    ) {
      return {
        ok: false,
        facebookUrl: normalizedFbUrl,
        finalUrl: null,
        emails: [],
        primaryEmail: null,
        email: null,
        alternateEmails: [],
        sourceMethod: 'facebook_page_rescue',
        error: 'missing_valid_venue_website_url',
      };
    }
    venueHost = parsedVenue.hostname.toLowerCase();
  } catch {
    return {
      ok: false,
      facebookUrl: normalizedFbUrl,
      finalUrl: null,
      emails: [],
      primaryEmail: null,
      email: null,
      alternateEmails: [],
      sourceMethod: 'facebook_page_rescue',
      error: 'missing_valid_venue_website_url',
    };
  }

  const res = await fetchPublicOrgWebsiteSafe(normalizedFbUrl, { fetchImpl, timeoutMs });
  if (!res.ok || !res.html) {
    return {
      ok: false,
      facebookUrl: normalizedFbUrl,
      finalUrl: res.finalUrl || normalizedFbUrl,
      emails: [],
      primaryEmail: null,
      email: null,
      alternateEmails: [],
      sourceMethod: 'facebook_page_rescue',
      error: res.error || 'facebook_fetch_failed',
    };
  }

  const decoded = decodeJsonEscapedText(decodeBasicHtmlEntities(res.html));
  const scored = new Map();
  const consider = (rawCandidate) => {
    let clean = String(rawCandidate || '')
      .trim()
      .replace(/^mailto:/i, '')
      .split(/[?#]/)[0]
      .replace(/^[<('"[\s]+|[>)'"\],\s.;:]+$/g, '')
      .toLowerCase();
    try {
      clean = decodeURIComponent(clean).trim().toLowerCase();
    } catch {
      /* keep raw */
    }
    if (
      !isAttributableOutreachEmail(clean, {
        websiteUrl: venueWebsiteUrl,
        organizationName: venueName,
        sourceMethod: 'facebook_page_rescue',
      })
    ) {
      return;
    }
    const score = scoreCandidateEmail(clean, {
      pageHost: venueHost,
      sourceMethod: 'facebook_page_rescue',
    });
    const prev = scored.get(clean);
    if (!prev || score > prev.score) {
      scored.set(clean, { email: clean, score });
    }
  };

  const cfRe = /data-cfemail\s*=\s*["']([0-9a-fA-F]{10,200})["']/gi;
  let cm;
  while ((cm = cfRe.exec(res.html)) !== null) {
    const cfEmail = decodeCloudflareEmailHex(cm[1]);
    if (cfEmail) consider(cfEmail);
  }

  const mailtoRe = /mailto:([^"'\s>?#\\]{5,160})/gi;
  while ((cm = mailtoRe.exec(decoded)) !== null) {
    consider(cm[1]);
  }

  const tokenRe = /\b([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{3,120}\.[a-zA-Z]{2,10})\b/g;
  let count = 0;
  while ((cm = tokenRe.exec(decoded)) !== null && count < 80) {
    count += 1;
    consider(cm[1]);
  }

  const emails = [...scored.values()].sort((a, b) => b.score - a.score).map((x) => x.email);
  return {
    ok: true,
    facebookUrl: normalizedFbUrl,
    finalUrl: res.finalUrl || normalizedFbUrl,
    emails,
    primaryEmail: emails[0] || null,
    email: emails[0] || null,
    alternateEmails: emails.slice(1, 5),
    sourceMethod: 'facebook_page_rescue',
    error: null,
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
        error: String(err?.cause?.code || err?.name || err?.message || 'fetch_failed').slice(0, 80),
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

function isMockedFetchImpl(fetchImpl) {
  return fetchImpl !== globalThis.fetch && !fetchImpl?.__isRealGlobalFetch;
}

/** The addresses in this list that bounced, complained or opted out. An unreadable list answers none: sending has its own check, which fails shut. */
async function readRefusedEmails(adm, emails) {
  const wanted = [...new Set(emails.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  if (!adm || typeof adm.from !== 'function' || wanted.length === 0) return new Set();
  try {
    const { data } = await adm
      .from('growth_suppressions')
      .select('normalized_value')
      .eq('suppression_type', 'email')
      // in-list: bounded 20 candidate addresses from one website
      .in('normalized_value', wanted);
    return new Set((Array.isArray(data) ? data : []).map((row) => row?.normalized_value).filter((value) => wanted.includes(value)));
  } catch {
    return new Set();
  }
}

async function filterEmailsByMxValidity(
  scoredCandidates,
  { dnsResolver = null, fetchImpl = globalThis.fetch, adm = null } = {}
) {
  const ranked = [...scoredCandidates].sort((a, b) => b.score - a.score).slice(0, 20);
  const refused = await readRefusedEmails(adm, ranked.map((c) => c.email));
  const topCandidates = ranked.filter((c) => !refused.has(String(c.email).toLowerCase())).slice(0, 6);
  if (topCandidates.length === 0) return [];

  // When running with mocked fetchImpl and no custom dnsResolver, do not hit live OS DNS for synthetic test fixture domains
  if (dnsResolver === null && isMockedFetchImpl(fetchImpl)) {
    return topCandidates;
  }

  const domainChecks = new Map();
  const uniqueDomains = [
    ...new Set(topCandidates.map((c) => c.email.split('@')[1]).filter(Boolean)),
  ];
  await Promise.all(
    uniqueDomains.map(async (domain) => {
      const check = await verifyEmailDomainMxRecords(domain, { dnsResolver, adm });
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
 * Crawls an organization website (homepage + bounded `/contact`, `/about`,
 * `/poker`, `/tournaments`, `/privacy-policy` subpages and up to 2 discovered
 * tournament/structure `.pdf` sheets when needed), ranks role inboxes
 * (`poker@`/`info@` > `marketing@`), verifies MX records (`verifyEmailDomainMxRecords`),
 * and returns primary + alternate emails alongside multi-channel contacts.
 */
export async function crawlWebsiteForVerifiedContacts(
  rawUrl,
  {
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    adm = null,
    organizationName = '',
    timeoutMs = 3000,
    followContactPages = true,
    extraSubpagePaths = [],
    maxSubpages = 3,
  } = {}
) {
  const home = await fetchPublicOrgWebsiteSafe(rawUrl, { fetchImpl, timeoutMs });
  if (!home.ok || !home.html) {
    return {
      ok: false,
      httpStatus: home.status || 0,
      error: home.error || null,
      homepageHtml: '',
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
      pdfUrls: [],
      outboundOrgUrls: [],
      error: home.error || 'homepage_unreachable',
    };
  }

  const effectiveSiteUrl = home.finalUrl || rawUrl;
  const firstPass = extractContactsFromOrgHtml(home.html, effectiveSiteUrl, { organizationName });
  const candidateMap = new Map();
  for (const item of firstPass.scoredCandidates || []) {
    candidateMap.set(item.email, {
      ...item,
      sourceHtml: home.html,
      sourceUrl: effectiveSiteUrl,
    });
  }

  let validHomeCandidates = await filterEmailsByMxValidity([...candidateMap.values()], {
    dnsResolver,
    fetchImpl,
    adm,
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
  const discoveredPdfs = [...(firstPass.pdfUrls || [])];
  const outboundOrgUrls = [...firstPass.outboundOrgUrls];

  if (shouldProbeSubpages) {
    const safeMaxSubpages = Math.max(1, Math.min(8, Number(maxSubpages) || 3));
    const subTargets = [...firstPass.contactSubpages];
    if (
      Array.isArray(extraSubpagePaths) &&
      extraSubpagePaths.length > 0 &&
      effectiveSiteUrl &&
      !isNewsOrAggregatorUrl(effectiveSiteUrl)
    ) {
      try {
        const u = new URL(effectiveSiteUrl);
        for (const extraPath of extraSubpagePaths) {
          if (!extraPath) continue;
          const candidateHref = new URL(extraPath, u.origin).href;
          if (candidateHref !== u.href && !subTargets.includes(candidateHref)) {
            subTargets.push(candidateHref);
          }
        }
      } catch {
        /* ignore */
      }
    }
    if (subTargets.length === 0 && effectiveSiteUrl && !isNewsOrAggregatorUrl(effectiveSiteUrl)) {
      try {
        const u = new URL(effectiveSiteUrl);
        for (const fallbackPath of FALLBACK_SUBPAGE_PROBE_PATHS.slice(0, 5)) {
          const candidateHref = new URL(fallbackPath, u.origin).href;
          if (candidateHref !== u.href && !subTargets.includes(candidateHref)) {
            subTargets.push(candidateHref);
          }
          if (subTargets.length >= safeMaxSubpages) break;
        }
      } catch {
        /* ignore */
      }
    }

    for (const subUrl of subTargets.slice(0, safeMaxSubpages)) {
      const subRes = await fetchPublicOrgWebsiteSafe(subUrl, { fetchImpl, timeoutMs: 2500 });
      if (!subRes.ok || !subRes.html) continue;
      const subExtracted = extractContactsFromOrgHtml(subRes.html, subRes.finalUrl || subUrl, {
        organizationName,
      });
      for (const item of subExtracted.scoredCandidates || []) {
        const prev = candidateMap.get(item.email);
        if (!prev || item.score > prev.score) {
          candidateMap.set(item.email, {
            ...item,
            sourceHtml: subRes.html,
            sourceUrl: subRes.finalUrl || subUrl,
          });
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
      for (const pdf of subExtracted.pdfUrls || []) {
        if (!discoveredPdfs.includes(pdf) && discoveredPdfs.length < 4) {
          discoveredPdfs.push(pdf);
        }
      }
      for (const ext of subExtracted.outboundOrgUrls) {
        if (!outboundOrgUrls.includes(ext) && outboundOrgUrls.length < 6) {
          outboundOrgUrls.push(ext);
        }
      }
      const hasStrongCandidate = [...candidateMap.values()].some(
        (c) => !isPenalizedMarketingOrPrEmail(c.email)
      );
      if (hasStrongCandidate) break;
    }

    validHomeCandidates = await filterEmailsByMxValidity([...candidateMap.values()], {
      dnsResolver,
      fetchImpl,
      adm,
    });
  }

  // Fallback to up to 2 discovered same-site tournament/structure `.pdf` sheets
  if (followContactPages && validHomeCandidates.length === 0 && discoveredPdfs.length > 0) {
    let siteHost = '';
    try {
      siteHost = new URL(effectiveSiteUrl).hostname.toLowerCase();
    } catch {
      siteHost = '';
    }
    for (const pdfUrl of discoveredPdfs.slice(0, 2)) {
      const pdfEmails = await extractAttributableEmailsFromPdfUrl(pdfUrl, {
        websiteUrl: effectiveSiteUrl,
        organizationName,
        fetchImpl,
        timeoutMs: 2800,
      });
      for (const email of pdfEmails) {
        const score = scoreCandidateEmail(email, {
          pageHost: siteHost,
          sourceMethod: 'pdf_structure',
        });
        const prev = candidateMap.get(email);
        if (!prev || score > prev.score) {
          candidateMap.set(email, { email, score, sourceMethod: 'pdf_structure' });
        }
      }
      if (candidateMap.size > 0) break;
    }
    if (candidateMap.size > 0) {
      validHomeCandidates = await filterEmailsByMxValidity([...candidateMap.values()], {
        dnsResolver,
        fetchImpl,
        adm,
      });
    }
  }

  const allEligibleEmails = [...candidateMap.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((c) => c.email);
  const validEmails = validHomeCandidates.map((c) => c.email);
  const primaryCandidate = validHomeCandidates[0] || null;

  return {
    ok: true,
    httpStatus: home.status || 200,
    homepageHtml: home.html,
    finalUrl: effectiveSiteUrl,
    emails: validEmails,
    allEligibleEmails,
    primaryEmail: primaryCandidate?.email || null,
    primaryEmailMethod: primaryCandidate?.sourceMethod || null,
    primaryEmailSourceHtml: primaryCandidate?.sourceHtml || home.html,
    primaryEmailSourceUrl: primaryCandidate?.sourceUrl || effectiveSiteUrl,
    alternateEmails: validEmails.slice(1, 5),
    mxVerified: Boolean(primaryCandidate?.email),
    phoneE164,
    city,
    state,
    facebookUrl,
    instagramUrl,
    contactFormUrl,
    contactSubpages: firstPass.contactSubpages,
    pdfUrls: discoveredPdfs,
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

const US_STATE_NAMES_FLAT = new Set([
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut',
  'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa',
  'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan',
  'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'newhampshire',
  'newjersey', 'newmexico', 'newyork', 'northcarolina', 'northdakota', 'ohio', 'oklahoma',
  'oregon', 'pennsylvania', 'rhodeisland', 'southcarolina', 'southdakota', 'tennessee',
  'texas', 'utah', 'vermont', 'virginia', 'washington', 'westvirginia', 'wisconsin', 'wyoming',
]);

/**
 * Produces a canonical cross-vertical organization identity key so one venue or
 * lodge appearing in `poker_venues` + `poker_series` + `charities` resolves to the
 * same 30-day cooldown identity while keeping distinct brands (e.g. "Texas Card House"
 * vs "Texas Poker Club") separate.
 */
export function normalizeOrganizationCooldownKey(orgName, state = '') {
  const raw = decodeBasicHtmlEntities(String(orgName || ''))
    .trim()
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, '');
  if (!raw) return '';

  let cleaned = raw
    .replace(/\s+[|/\u2013\u2014-]\s+.*$/, ' ')
    .replace(/\b(?:inc|incorporated|llc|l\.l\.c\.|ltd|corp|corporation)\b\.?/gi, ' ')
    .replace(/^the\s+/i, '')
    .replace(
      /\b(?:annual|winter|summer|spring|fall|autumn|holiday)\b/gi,
      ' '
    )
    .replace(
      /\b(?:charity\s+poker\s+(?:gala|tournament|night|series|event)|poker\s+(?:series|tour|classic|open|championship|festival)|championship\s+series|championship|series|classic|fundraiser|gala)\b/gi,
      ' '
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const strippedVenuePhrase = cleaned
    .replace(
      /\b(?:social\s+card\s+club|social\s+poker\s+club|poker\s+club|card\s+club|card\s+room|poker\s+room|card\s+house|poker\s+house|social\s+club|casino\s+resort|world\s+casino|casino)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
  const strippedFlat = strippedVenuePhrase.replace(/\s+/g, '');
  if (strippedFlat.length >= 4 && !US_STATE_NAMES_FLAT.has(strippedFlat)) {
    cleaned = strippedVenuePhrase;
  }

  const stem = cleaned.replace(/\s+/g, '');
  if (stem.length < 3) return '';
  const normState = normalizeUsStateCode(state) || String(state || '').trim().toUpperCase().slice(0, 2);
  return normState && /^[A-Z]{2}$/.test(normState) ? `${stem}|${normState.toLowerCase()}` : stem;
}

export function organizationCooldownKeysMatch(keyA, keyB) {
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;
  const [stemA, stateA] = String(keyA).split('|');
  const [stemB, stateB] = String(keyB).split('|');
  if (!stemA || stemA !== stemB) return false;
  if (stateA && stateB) return stateA === stateB;
  return stemA.length >= 6;
}

export async function hasRecentOrganizationOutreachCooldown(
  supabase,
  {
    organizationName = '',
    state = '',
    venueId = null,
    excludeQueueId = null,
    referenceDate = new Date(),
    cooldownDays = 30,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') return false;
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const refMs = Number.isFinite(refDate.getTime()) ? refDate.getTime() : Date.now();
  const sinceIso = new Date(refMs - Math.max(1, Number(cooldownDays) || 30) * 86_400_000).toISOString();
  const normVenueId =
    venueId !== null && venueId !== undefined && venueId !== '' && Number(venueId) > 0
      ? Math.trunc(Number(venueId))
      : null;
  const targetKey = normalizeOrganizationCooldownKey(organizationName, state);
  if (!normVenueId && !targetKey) return false;

  try {
    if (normVenueId) {
      const { data: venueRows, error: venueErr } = await supabase
        .from('growth_auto_outreach_queue')
        .select('id, venue_id, outreach_status, touch_count, touch1_sent_at')
        .eq('venue_id', normVenueId)
        .limit(30);
      if (!venueErr && Array.isArray(venueRows)) {
        const venueHit = venueRows.some((r) => {
          if (!r?.id || (excludeQueueId && r.id === excludeQueueId)) return false;
          const st = String(r.outreach_status || '').trim().toLowerCase();
          if (['skipped', 'failed', 'queued'].includes(st)) return false;
          if (r.touch1_sent_at != null) return String(r.touch1_sent_at) >= sinceIso;
          return Number(r.touch_count || 0) > 0;
        });
        if (venueHit) return true;
      }
    }

    if (targetKey) {
      const { data: recentRows, error: recentErr } = await supabase
        .from('growth_auto_outreach_queue')
        .select('id, organization_name, state, venue_id, outreach_status, touch_count, touch1_sent_at')
        .gte('touch1_sent_at', sinceIso)
        .limit(250);
      if (!recentErr && Array.isArray(recentRows)) {
        const orgHit = recentRows.some((r) => {
          if (!r?.id || (excludeQueueId && r.id === excludeQueueId)) return false;
          const st = String(r.outreach_status || '').trim().toLowerCase();
          if (['skipped', 'failed', 'queued'].includes(st)) return false;
          if (r.touch1_sent_at == null || String(r.touch1_sent_at) < sinceIso) return false;
          const candKey = normalizeOrganizationCooldownKey(r.organization_name, r.state);
          return organizationCooldownKeysMatch(targetKey, candKey);
        });
        if (orgHit) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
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
const BLOCKED_DIRECTORY_HYGIENE_STATUSES = new Set([
  'permanently_closed',
  'suspect_parked',
  'dead_domain',
]);

function normalizeIngestLocaleCode(rawLang) {
  const clean = String(rawLang || '').trim().toLowerCase().slice(0, 2);
  if (clean === 'es' || clean === 'pt') return clean;
  return 'en';
}

function normalizeInternationalPhoneE164(rawPhone) {
  const clean = String(rawPhone || '').trim();
  if (!clean) return null;
  if (/^\+[1-9]\d{7,14}$/.test(clean)) return clean;
  return normalizePhoneE164(clean);
}

function buildDeterministicMultiChannelContactKey({
  explicitKey = null,
  organizationName = '',
  sourceUrl = '',
  websiteUrl = '',
  phoneE164 = '',
} = {}) {
  if (typeof explicitKey === 'string' && /^multichannel:[a-z0-9_-]{3,96}$/i.test(explicitKey.trim())) {
    return explicitKey.trim().toLowerCase();
  }
  const slugBase = String(organizationName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const hashSeed = String(websiteUrl || sourceUrl || phoneE164 || organizationName || 'lead')
    .trim()
    .toLowerCase();
  const shortHash = createHash('sha256').update(hashSeed).digest('hex').slice(0, 10);
  return `multichannel:${slugBase ? `${slugBase}-${shortHash}` : shortHash}`;
}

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
    tableCount = null,
    socialLeadId = null,
    city = null,
    state = null,
    prospectTimezone: inputProspectTimezone = null,
    language = null,
    localePreference = null,
    directoryHygieneStatus = null,
    excludeFromOutreach = false,
    eventDate = null,
    sourceRefCode = null,
    multichannelContactKey = null,
    prebuiltAssetPath = null,
    whaleScore = 82,
    extraMetadata = {},
    nowIso = new Date().toISOString(),
  }
) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const normalizedPhoneE164 = normalizeInternationalPhoneE164(
    phoneE164 || extraMetadata?.phoneE164 || extraMetadata?.phone_e164
  );
  const resolvedContactFormUrl = sanitizeHttpUrl(
    contactFormUrl || extraMetadata?.contactFormUrl || extraMetadata?.contact_form_url || '',
    500
  );
  const resolvedFacebookUrl = sanitizeHttpUrl(
    socialLinks?.facebookUrl || extraMetadata?.facebookUrl || extraMetadata?.facebook_url || '',
    300
  );
  const resolvedInstagramUrl = sanitizeHttpUrl(
    socialLinks?.instagramUrl || extraMetadata?.instagramUrl || extraMetadata?.instagram_url || '',
    300
  );
  const hasMultiChannelFallback = Boolean(
    resolvedContactFormUrl || resolvedFacebookUrl || resolvedInstagramUrl || normalizedPhoneE164
  );

  const fallbackVenueOrProspectOrg = sanitizeProspectOrganizationName(
    organizationName,
    extraMetadata?.hostVenueName || prospectName || '',
    websiteUrl || sourceUrl || ''
  );

  const rawResolvedTableCount = Number(
    tableCount ??
      extraMetadata?.tableCount ??
      extraMetadata?.table_count ??
      extraMetadata?.pokerTables ??
      extraMetadata?.poker_tables
  );
  const normalizedTableCount =
    Number.isFinite(rawResolvedTableCount) &&
    rawResolvedTableCount >= 1 &&
    rawResolvedTableCount <= 500
      ? Math.round(rawResolvedTableCount)
      : null;

  // Multi-channel persistence when no email was extracted, without enqueueing email outreach
  if (!cleanEmail && hasMultiChannelFallback) {
    if (
      isScraperDisqualifiedDomainOrOrg({
        domain: '',
        url: websiteUrl || sourceUrl || '',
        organizationName: fallbackVenueOrProspectOrg,
        vertical,
        email: '',
      })
    ) {
      return { queued: false, reason: 'disqualified_non_prospect_domain' };
    }
    const {
      homepageHtml: mcHtml = '',
      evidenceHtml: mcEvHtml = '',
      httpStatus: mcHttpStatus = null,
      mxReason: mcMxReason = '',
      ...mcPersistedMeta
    } = extraMetadata && typeof extraMetadata === 'object' ? extraMetadata : {};
    void mcEvHtml;
    void mcHttpStatus;
    void mcMxReason;
    const mcVertical = toDbGrowthVertical(
      resolveCommercialOrCharityVertical({
        vertical,
        organizationName: fallbackVenueOrProspectOrg,
        text: mcHtml ? extractVisibleTextAndMetaFromHtml(mcHtml).slice(0, 4000) : '',
      })
    );
    const mcTrimmedSource = String(sourceType || '').trim().toLowerCase();
    const mcSafeSourceType = normalizeAutoOutreachSourceType(
      mcVertical === 'charities' && mcTrimmedSource === 'vendor_website'
        ? 'charity_event_website'
        : mcTrimmedSource
    );
    const roleByVert = {
      poker_clubs: 'club_manager',
      charities: 'charity_organizer',
      bar_leagues: 'bar_league_host',
      casino_vendors: 'vendor_operator',
      college_corporate: 'campus_organizer',
      creators: 'creator_partner',
      home_games: 'host',
      online_players: 'online_player',
    };
    const mcRoleType = toDbGrowthRoleType(roleByVert[mcVertical] || 'host', mcVertical);
    const mcOrg = String(fallbackVenueOrProspectOrg || 'Poker Organizer').trim().slice(0, 140);
    const mcName = (cleanSingleProspectOrgCandidate(prospectName) || mcOrg).slice(0, 120);
    const mcCity = city ? String(city).trim().slice(0, 80) : null;
    const mcState = normalizeUsStateCode(state);
    const mcLang = normalizeIngestLocaleCode(
      localePreference ||
        language ||
        mcPersistedMeta.localePreference ||
        mcPersistedMeta.locale_preference ||
        'en'
    );
    const mcHygieneStatus = String(
      directoryHygieneStatus ||
        mcPersistedMeta.directoryHygieneStatus ||
        mcPersistedMeta.directory_hygiene_status ||
        'active'
    )
      .trim()
      .toLowerCase();
    const mcExclude = Boolean(
      excludeFromOutreach === true ||
        mcPersistedMeta.excludeFromOutreach === true ||
        mcPersistedMeta.exclude_from_outreach === true ||
        BLOCKED_DIRECTORY_HYGIENE_STATUSES.has(mcHygieneStatus)
    );
    const mcContactKey = buildDeterministicMultiChannelContactKey({
      explicitKey: multichannelContactKey,
      organizationName: mcOrg,
      sourceUrl: sourceUrl || '',
      websiteUrl: websiteUrl || '',
      phoneE164: normalizedPhoneE164 || '',
    });
    const rawEventKickoff = String(
      eventDate || mcPersistedMeta.eventKickoffDate || mcPersistedMeta.event_kickoff_date || ''
    ).trim();
    const mcEventDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEventKickoff) ? rawEventKickoff : null;

    let capturedLeadId = null;
    let tableCode = null;
    try {
      const { data: exCap } = await supabase
        .from('growth_captured_leads')
        .select('id, table_code, converted_user_id, triage_status')
        .eq('vertical', mcVertical)
        .eq('contact_key', mcContactKey)
        .limit(1);
      const foundCap = Array.isArray(exCap) ? exCap[0] || null : null;
      if (foundCap?.id) {
        capturedLeadId = foundCap.id;
        tableCode = foundCap.table_code;
      } else {
        tableCode = generateTableCode(mcVertical);
        const capTok = randomBytes(24).toString('hex');
        const capHash = createHash('sha256').update(capTok).digest('hex');
        const { data: insCap } = await supabase
          .from('growth_captured_leads')
          .insert({
            capture_token_hash: capHash,
            table_code: tableCode,
            vertical: mcVertical,
            role_type: mcRoleType,
            language: mcLang,
            email: null,
            phone_e164: normalizedPhoneE164,
            contact_key: mcContactKey,
            display_name: mcName,
            organization_name: mcOrg,
            city: mcCity,
            state: mcState,
            ...(normalizedTableCount !== null ? { table_count: normalizedTableCount } : {}),
            ...(mcEventDate ? { event_date: mcEventDate } : {}),
            ...(sourceRefCode ? { source_ref_code: String(sourceRefCode).slice(0, 64) } : {}),
            whale_score: Math.max(55, Math.min(99, Math.round(Number(whaleScore) || 82))),
            triage_status: 'new',
            step_completed: 1,
            utm_source: 'autonomous_scraper',
            utm_medium: 'multichannel_ingest',
            utm_campaign: mcSafeSourceType,
            tool_config: {
              autoScraped: true,
              multichannelOnly: true,
              autoSourceType: mcSafeSourceType,
              ...(mcTrimmedSource && mcTrimmedSource !== mcSafeSourceType
                ? { subSource: mcTrimmedSource }
                : {}),
              ...(socialLeadId ? { socialLeadId } : {}),
              sourceUrl: sourceUrl || websiteUrl || null,
              websiteUrl: websiteUrl || null,
              localePreference: mcLang,
              directoryHygieneStatus: mcHygieneStatus || 'active',
              excludeFromOutreach: mcExclude,
              directoryHygiene: {
                status: mcHygieneStatus || 'active',
                excludeFromOutreach: mcExclude,
              },
              ...(resolvedContactFormUrl ? { contactFormUrl: resolvedContactFormUrl } : {}),
              ...(resolvedFacebookUrl ? { facebookUrl: resolvedFacebookUrl } : {}),
              ...(resolvedInstagramUrl ? { instagramUrl: resolvedInstagramUrl } : {}),
              ...(socialLinks && typeof socialLinks === 'object' ? { socialLinks } : {}),
              ...mcPersistedMeta,
            },
            updated_at: nowIso,
          })
          .select('id, table_code')
          .maybeSingle();
        if (insCap?.id) {
          capturedLeadId = insCap.id;
          tableCode = insCap.table_code || tableCode;
        }
      }
    } catch {
      /* non-fatal multi-channel insert */
    }

    return {
      queued: false,
      persistedMultiChannel: Boolean(capturedLeadId),
      reason: 'multichannel_no_email_persisted',
      capturedLeadId,
      tableCode,
      contactKey: mcContactKey,
      vertical: mcVertical,
      organizationName: mcOrg,
    };
  }
  if (
    isScraperDisqualifiedDomainOrOrg({
      domain: cleanEmail.includes('@') ? cleanEmail.split('@')[1] : '',
      url: websiteUrl || sourceUrl || '',
      organizationName: fallbackVenueOrProspectOrg,
      vertical,
      email: cleanEmail,
    })
  ) {
    return { queued: false, reason: 'disqualified_non_prospect_domain' };
  }
  if (
    !isEligibleScrapedOutreachEmail(cleanEmail, {
      sourceMethod: extraMetadata?.extractionMethod || 'mailto',
    })
  ) {
    return { queued: false, reason: 'ineligible_email' };
  }
  if (
    !isAttributableOutreachEmail(cleanEmail, {
      websiteUrl,
      organizationName: [fallbackVenueOrProspectOrg, organizationName, extraMetadata?.hostVenueName]
        .filter(Boolean)
        .join(' '),
      sourceMethod: extraMetadata?.extractionMethod,
    })
  ) {
    return { queued: false, reason: 'unattributed_email' };
  }
  const { homepageHtml: earlyHtml = '' } =
    extraMetadata && typeof extraMetadata === 'object' ? extraMetadata : {};
  const earlyHtmlOrg = resolveTrueOrganizationNameFromHtml(
    earlyHtml,
    cleanSingleProspectOrgCandidate(organizationName) ||
      cleanSingleProspectOrgCandidate(extraMetadata?.hostVenueName) ||
      cleanSingleProspectOrgCandidate(prospectName) ||
      '',
    websiteUrl || sourceUrl || ''
  );
  const earlyResolvedOrg = sanitizeProspectOrganizationName(
    earlyHtmlOrg,
    extraMetadata?.hostVenueName || fallbackVenueOrProspectOrg,
    websiteUrl || sourceUrl || ''
  );
  const earlySignalsText = [
    extraMetadata?.discoveryQuery || '',
    earlyHtml ? extractVisibleTextAndMetaFromHtml(earlyHtml).slice(0, 4000) : '',
  ]
    .filter(Boolean)
    .join(' ');
  const resolvedInputVertical = resolveCommercialOrCharityVertical({
    vertical,
    organizationName: earlyResolvedOrg || fallbackVenueOrProspectOrg,
    text: earlySignalsText,
  });
  if (
    isScraperDisqualifiedDomainOrOrg({
      domain: cleanEmail.split('@')[1] || '',
      url: websiteUrl || sourceUrl || '',
      organizationName: earlyResolvedOrg,
      vertical: resolvedInputVertical,
      email: cleanEmail,
    })
  ) {
    return { queued: false, reason: 'disqualified_non_prospect_domain' };
  }
  if (await isEmailBlockedFromAutoOutreach(supabase, cleanEmail)) {
    return { queued: false, reason: 'already_queued_or_suppressed' };
  }
  if (
    sourceType !== 'inbound_referral' &&
    (await hasRecentOrganizationOutreachCooldown(supabase, {
      organizationName: earlyResolvedOrg || fallbackVenueOrProspectOrg,
      state,
      venueId,
      referenceDate: nowIso ? new Date(nowIso) : new Date(),
    }))
  ) {
    return { queued: false, reason: 'org_cooldown_30d' };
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
  const dbVertical = toDbGrowthVertical(resolvedInputVertical);
  const trimmedInputSource = String(sourceType || '')
    .trim()
    .toLowerCase();
  const rawSourceType =
    dbVertical === 'charities' && trimmedInputSource === 'vendor_website'
      ? 'charity_event_website'
      : trimmedInputSource;
  const safeSourceType = normalizeAutoOutreachSourceType(rawSourceType);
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
  const {
    homepageHtml: transientHtml = '',
    evidenceHtml: transientEvidenceHtml = '',
    httpStatus: metaHttpStatus = null,
    mxReason: metaMxReason = '',
    ...persistedExtraMetadata
  } = extraMetadata && typeof extraMetadata === 'object' ? extraMetadata : {};

  const explicitHygieneStatus = String(
    directoryHygieneStatus ||
      persistedExtraMetadata.directoryHygieneStatus ||
      persistedExtraMetadata.directory_hygiene_status ||
      ''
  )
    .trim()
    .toLowerCase();
  const explicitExcludeFlag = Boolean(
    excludeFromOutreach === true ||
      persistedExtraMetadata.excludeFromOutreach === true ||
      persistedExtraMetadata.exclude_from_outreach === true ||
      BLOCKED_DIRECTORY_HYGIENE_STATUSES.has(explicitHygieneStatus)
  );

  const computedDirectoryHygiene =
    persistedExtraMetadata.directoryHygiene &&
    typeof persistedExtraMetadata.directoryHygiene === 'object'
      ? persistedExtraMetadata.directoryHygiene
      : classifyVenueDirectoryHygiene({
          httpStatus: metaHttpStatus,
          html: transientHtml || transientEvidenceHtml || '',
          title: extractHtmlPageTitleOrHeading(transientHtml || transientEvidenceHtml || ''),
          mxReason: metaMxReason,
        });
  const finalHygieneStatus =
    explicitHygieneStatus || computedDirectoryHygiene.status || 'active';
  const finalHygieneExcluded = Boolean(
    explicitExcludeFlag ||
      computedDirectoryHygiene.excludeFromOutreach ||
      BLOCKED_DIRECTORY_HYGIENE_STATUSES.has(finalHygieneStatus)
  );
  const directoryHygiene = {
    ...computedDirectoryHygiene,
    status: finalHygieneStatus,
    excludeFromOutreach: finalHygieneExcluded,
    ...(finalHygieneExcluded && !computedDirectoryHygiene.reason
      ? { reason: `explicit_${finalHygieneStatus}` }
      : {}),
  };

  const explicitEvidenceSnippet = String(
    persistedExtraMetadata.evidenceSnippet || persistedExtraMetadata.evidence_snippet || ''
  )
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  const explicitEvidenceSourceUrl = sanitizeHttpUrl(
    persistedExtraMetadata.evidenceSourceUrl || persistedExtraMetadata.evidence_source_url || '',
    500
  );
  const rawConfTier = String(
    persistedExtraMetadata.domainConfidenceTier || persistedExtraMetadata.domain_confidence_tier || ''
  )
    .trim()
    .toUpperCase();
  const explicitConfidenceTier = ['A+', 'A', 'B', 'C'].includes(rawConfTier)
    ? rawConfTier === 'A'
      ? 'A+'
      : rawConfTier
    : '';

  const baseDomEvidence =
    persistedExtraMetadata.domEvidence &&
    typeof persistedExtraMetadata.domEvidence === 'object'
      ? persistedExtraMetadata.domEvidence
      : buildScrapedEmailDomEvidence({
          email: cleanEmail,
          html: transientEvidenceHtml || transientHtml || '',
          sourceUrl:
            explicitEvidenceSourceUrl ||
            persistedExtraMetadata.evidenceSourceUrl ||
            sourceUrl ||
            websiteUrl ||
            '',
          canonicalWebsite: websiteUrl || sourceUrl || '',
          sourceMethod: persistedExtraMetadata.extractionMethod || '',
          verifiedAt: nowIso,
        });
  const domEvidence = {
    ...baseDomEvidence,
    ...(explicitEvidenceSnippet ? { snippet: explicitEvidenceSnippet } : {}),
    ...(explicitEvidenceSourceUrl ? { sourceUrl: explicitEvidenceSourceUrl } : {}),
    ...(explicitConfidenceTier ? { confidenceTier: explicitConfidenceTier } : {}),
  };

  const explicitPeakTrigger = String(
    persistedExtraMetadata.peakCrunchTrigger || persistedExtraMetadata.peak_crunch_trigger || ''
  ).trim();
  const explicitOperationalHook = String(
    persistedExtraMetadata.operationalHookLine || persistedExtraMetadata.operational_hook_line || ''
  ).trim();
  const peakFloorCrunch =
    persistedExtraMetadata.peakFloorCrunch &&
    typeof persistedExtraMetadata.peakFloorCrunch === 'object'
      ? persistedExtraMetadata.peakFloorCrunch
      : explicitPeakTrigger && explicitPeakTrigger !== 'none'
        ? {
            trigger: explicitPeakTrigger,
            hookLine: explicitOperationalHook || null,
            priorityBoost:
              persistedExtraMetadata.peakCrunchBoost !== undefined &&
              persistedExtraMetadata.peakCrunchBoost !== null
                ? Number(persistedExtraMetadata.peakCrunchBoost) || 0
                : 10,
          }
        : detectPeakFloorCrunchSignal({
            venue: { name: organizationName || prospectName || '' },
            upcomingSeriesCount: Number(persistedExtraMetadata.upcomingSeriesCount || 0),
            maxGuaranteeDollars: Number(persistedExtraMetadata.maxGuaranteeDollars || 0),
            feedStaleHours: Number(persistedExtraMetadata.feedStaleHours || 0),
            competitorSystem:
              persistedExtraMetadata.competitorSystem ||
              persistedExtraMetadata.competitorMentioned ||
              persistedExtraMetadata.competitor_mentioned ||
              '',
            pageText: transientHtml ? extractVisibleTextAndMetaFromHtml(transientHtml).slice(0, 6000) : '',
          });

  const effectiveWhaleScore = Math.max(
    55,
    Math.min(
      99,
      Math.round(Number(whaleScore) || 82) + Number(peakFloorCrunch?.priorityBoost || 0)
    )
  );

  const resolvedLocale = normalizeIngestLocaleCode(
    localePreference ||
      language ||
      persistedExtraMetadata.localePreference ||
      persistedExtraMetadata.locale_preference ||
      'en'
  );

  const preservedSubSource =
    persistedExtraMetadata.subSource ||
    (trimmedInputSource && trimmedInputSource !== safeSourceType ? trimmedInputSource : null);
  const enrichedPersistedMetadata = {
    ...persistedExtraMetadata,
    domEvidence,
    directoryHygiene,
    directoryHygieneStatus: directoryHygiene.status,
    excludeFromOutreach: directoryHygiene.excludeFromOutreach,
    localePreference: resolvedLocale,
    ...(resolvedFacebookUrl ? { facebookUrl: resolvedFacebookUrl } : {}),
    ...(resolvedInstagramUrl ? { instagramUrl: resolvedInstagramUrl } : {}),
    ...(resolvedContactFormUrl ? { contactFormUrl: resolvedContactFormUrl } : {}),
    ...(peakFloorCrunch && peakFloorCrunch.trigger !== 'none' ? { peakFloorCrunch } : {}),
    ...(preservedSubSource ? { subSource: preservedSubSource } : {}),
  };
  const resolvedTrueOrg = sanitizeProspectOrganizationName(
    resolveTrueOrganizationNameFromHtml(
      transientHtml,
      cleanSingleProspectOrgCandidate(organizationName) ||
        cleanSingleProspectOrgCandidate(extraMetadata?.hostVenueName) ||
        cleanSingleProspectOrgCandidate(prospectName) ||
        '',
      websiteUrl || sourceUrl || ''
    ),
    extraMetadata?.hostVenueName || '',
    websiteUrl || sourceUrl || ''
  );
  const cleanOrg = String(resolvedTrueOrg || 'Poker Organizer').trim().slice(0, 140);
  const sanitizedProspectCandidate = cleanSingleProspectOrgCandidate(prospectName);
  const cleanName = (sanitizedProspectCandidate || cleanOrg).slice(0, 120);
  const cleanCity = city ? String(city).trim().slice(0, 80) : null;
  const cleanState = normalizeUsStateCode(state);
  const rawTzCandidate = String(
    inputProspectTimezone ||
      persistedExtraMetadata.prospectTimezone ||
      persistedExtraMetadata.prospect_timezone ||
      ''
  ).trim();
  const prospectTimezone =
    rawTzCandidate && rawTzCandidate.includes('/')
      ? rawTzCandidate.slice(0, 64)
      : resolveProspectTimezoneFromState(cleanState);
  const contactKey = `email:${cleanEmail}`;
  const rawKickoffDate = String(
    eventDate ||
      persistedExtraMetadata.eventKickoffDate ||
      persistedExtraMetadata.event_kickoff_date ||
      ''
  ).trim();
  const cleanEventDate = /^\d{4}-\d{2}-\d{2}$/.test(rawKickoffDate) ? rawKickoffDate : null;

  const normalizedVenueId =
    venueId !== null &&
    venueId !== undefined &&
    venueId !== '' &&
    Number.isFinite(Number(venueId)) &&
    Number(venueId) > 0 &&
    Math.trunc(Number(venueId)) !== 1996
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
      .select('id, table_code, table_count, step_completed, converted_user_id, triage_status, tool_config')
      .eq('vertical', dbVertical)
      .eq('contact_key', contactKey)
      .limit(1);

    const foundCap = Array.isArray(existingCap) ? existingCap[0] || null : null;
    if (foundCap?.id) {
      if (!directoryHygiene.excludeFromOutreach && (foundCap.converted_user_id || foundCap.triage_status === 'suppressed')) {
        return { queued: false, reason: 'already_converted_or_suppressed' };
      }
      capturedLeadId = foundCap.id;
      tableCode = foundCap.table_code;
      if (directoryHygiene.excludeFromOutreach || (foundCap.table_count == null && normalizedTableCount !== null)) {
        const prevTc =
          foundCap.tool_config && typeof foundCap.tool_config === 'object' && !Array.isArray(foundCap.tool_config)
            ? foundCap.tool_config
            : {};
        await Promise.resolve(
          supabase
            .from('growth_captured_leads')
            .update({
              ...(foundCap.table_count == null && normalizedTableCount !== null
                ? { table_count: normalizedTableCount }
                : {}),
              ...(directoryHygiene.excludeFromOutreach
                ? {
                    tool_config: {
                      ...prevTc,
                      directoryHygieneStatus: directoryHygiene.status,
                      excludeFromOutreach: true,
                      directoryHygiene,
                    },
                  }
                : {}),
              updated_at: nowIso,
            })
            .eq('id', foundCap.id)
            .select('id')
        ).catch(() => null);
      }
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
          language: resolvedLocale,
          email: cleanEmail,
          phone_e164: normalizedPhoneE164,
          contact_key: contactKey,
          display_name: cleanName,
          organization_name: cleanOrg,
          city: cleanCity,
          state: cleanState,
          ...(normalizedTableCount !== null ? { table_count: normalizedTableCount } : {}),
          ...(cleanEventDate ? { event_date: cleanEventDate } : {}),
          ...(sourceRefCode ? { source_ref_code: String(sourceRefCode).slice(0, 64) } : {}),
          whale_score: effectiveWhaleScore,
          triage_status: directoryHygiene.excludeFromOutreach ? 'suppressed' : 'new',
          step_completed: 1,
          utm_source: 'autonomous_scraper',
          utm_medium: 'auto_outreach',
          utm_campaign: safeSourceType,
          tool_config: {
            autoScraped: true,
            autoSourceType: safeSourceType,
            ...(socialLeadId ? { socialLeadId } : {}),
            sourceUrl: sourceUrl || websiteUrl || null,
            websiteUrl: websiteUrl || null,
            ...(cleanAlternates.length > 0 ? { alternateEmails: cleanAlternates } : {}),
            ...(resolvedContactFormUrl ? { contactFormUrl: resolvedContactFormUrl } : {}),
            ...(socialLinks && typeof socialLinks === 'object' ? { socialLinks } : {}),
            ...(normalizedVenueId
              ? { matchedVenueId: String(normalizedVenueId), matchedVenueName: cleanOrg }
              : {}),
            ...(normalizedSeriesId !== null ? { matchedSeriesId: String(normalizedSeriesId) } : {}),
            ...enrichedPersistedMetadata,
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

  if (directoryHygiene.excludeFromOutreach) {
    return {
      queued: false,
      reason: `directory_hygiene_${directoryHygiene.status}`,
      capturedLeadId,
      tableCode,
      directoryHygiene,
    };
  }

  const trackingToken = `ao_${randomBytes(14).toString('hex')}`;
  const demoUrl = `${SITE_ORIGIN}${resolveVerticalClubJaqkDemoPath(dbVertical, {
    orgName: cleanOrg,
    outreachToken: trackingToken,
    sourceType: safeSourceType,
    seriesId: normalizedSeriesId,
  })}`;
  const prebuiltAssetUrl = buildPrebuiltDestinationForProspect({
    vertical: dbVertical,
    organizationName: cleanOrg,
    venueId: normalizedVenueId,
    venueSlug,
    city: cleanCity,
    state: cleanState,
    prebuiltAssetPath,
  });

  const { data: queuedRow, error: queueErr } = await supabase
    .from('growth_auto_outreach_queue')
    .upsert(
      {
        dedupe_key: `email:${cleanEmail}`,
        tracking_token: trackingToken,
        prospect_email: cleanEmail,
        prospect_phone: normalizedPhoneE164,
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
        prospect_timezone: prospectTimezone,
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
          ...enrichedPersistedMetadata,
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
    prospectTimezone,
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

function buildDeterministicVenueCandidateOrigins(venue) {
  const rawSource = String(venue?.slug || venue?.name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/&/g, 'and')
    .toLowerCase();
  const cityToken = String(venue?.city || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const stateToken = String(venue?.state || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  let slugWords = rawSource
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w && !/^(?:llc|inc|corp|ltd|the)$/.test(w));

  if (slugWords.length > 2 && stateToken && slugWords[slugWords.length - 1] === stateToken) {
    slugWords = slugWords.slice(0, -1);
  }
  if (slugWords.length > 2 && cityToken && slugWords[slugWords.length - 1] === cityToken) {
    slugWords = slugWords.slice(0, -1);
  }

  const clean = slugWords.join('');
  if (clean.length < 4 || clean.length > 48) return [];

  const strippedGamingSuffix = clean.replace(
    /(?:poker(?:club|room|house|lounge)?|card(?:club|house|room))$/,
    ''
  );
  const base = strippedGamingSuffix.length >= 4 ? strippedGamingSuffix : clean;
  const prefersHouse = /\bhouse\b/i.test(`${venue?.name || ''} ${venue?.slug || ''}`);

  const stems = [];
  const pushStem = (s) => {
    if (s && s.length >= 4 && s.length <= 52 && !stems.includes(s)) {
      stems.push(s);
    }
  };

  pushStem(clean);
  pushStem(`${base}poker`);
  pushStem(prefersHouse ? `${base}cardhouse` : `${base}cardclub`);
  if (base !== clean) pushStem(base);

  return stems.slice(0, 3).map((s) => `https://${s}.com`);
}

const US_STATE_CODE_TO_FULL_LOWER = Object.freeze({
  AL: 'alabama', AK: 'alaska', AZ: 'arizona', AR: 'arkansas', CA: 'california',
  CO: 'colorado', CT: 'connecticut', DE: 'delaware', DC: 'district of columbia', FL: 'florida',
  GA: 'georgia', HI: 'hawaii', ID: 'idaho', IL: 'illinois', IN: 'indiana',
  IA: 'iowa', KS: 'kansas', KY: 'kentucky', LA: 'louisiana', ME: 'maine',
  MD: 'maryland', MA: 'massachusetts', MI: 'michigan', MN: 'minnesota', MS: 'mississippi',
  MO: 'missouri', MT: 'montana', NE: 'nebraska', NV: 'nevada', NH: 'new hampshire',
  NJ: 'new jersey', NM: 'new mexico', NY: 'new york', NC: 'north carolina', ND: 'north dakota',
  OH: 'ohio', OK: 'oklahoma', OR: 'oregon', PA: 'pennsylvania', RI: 'rhode island',
  SC: 'south carolina', SD: 'south dakota', TN: 'tennessee', TX: 'texas', UT: 'utah',
  VT: 'vermont', VA: 'virginia', WA: 'washington', WV: 'west virginia', WI: 'wisconsin',
  WY: 'wyoming',
});

function venueHtmlMentionsPokerAndGeo(html, venue) {
  const visible = extractVisibleTextAndMetaFromHtml(html);
  if (!visible) return false;
  if (
    !/\b(?:poker|hold\s*'?em|holdem|omaha|card\s*(?:room|club|house)|cardroom|cardhouse|cardclub)\b/i.test(
      visible
    )
  ) {
    return false;
  }
  const cleanCity = String(venue?.city || '').trim().toLowerCase();
  const normState = normalizeUsStateCode(venue?.state);
  if (!cleanCity && !normState) return true;

  const padded = ` ${visible.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const cityNorm = cleanCity.replace(/[^a-z0-9]+/g, ' ').trim();
  if (cityNorm.length >= 3 && padded.includes(` ${cityNorm} `)) {
    return true;
  }
  if (normState) {
    const stateLower = normState.toLowerCase();
    const stateFull = US_STATE_CODE_TO_FULL_LOWER[normState] || '';
    if (padded.includes(` ${stateLower} `)) return true;
    if (stateFull && padded.includes(` ${stateFull} `)) return true;
  }
  return false;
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

  const rawAddr = String(venue?.address || '').trim();
  if (!phone && !rawAddr) {
    const cityWords = String(venue?.city || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const stateCode = String(venue?.state || '')
      .toLowerCase()
      .replace(/[^a-z]+/g, '')
      .trim();
    if (cityWords.length >= 3 && text.includes(` ${cityWords} `)) return true;
    if (stateCode.length === 2 && text.includes(` ${stateCode} `)) return true;
    return false;
  }

  const street = rawAddr.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  const name = street.slice(1).find((word) => word.length > 2 && !/^(?:north|south|east|west|suite|the)$/.test(word));
  if (!/^\d+$/.test(street[0] || '') || !name) return false;
  return new RegExp(` ${street[0]} (?:[a-z0-9]+ ){0,3}${name} `).test(text);
}

/**
 * Is this page the nonprofit's own site? Its name and town are all the public
 * tax record gives, so the page must carry every distinctive word of the name
 * and the town. Until 2026-12-31 one word was enough: "golden" gave an Inkster
 * Elks lodge golden.com, and "path" gave an Arizona charity a stranger's site.
 */
export function pageIsThisOrganization(html, { name, city } = {}) {
  const text = ` ${extractVisibleTextAndMetaFromHtml(html).toLowerCase().replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const plain = (value) => String(value || '').toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const words = plain(name).split(' ').filter((word) => word.length >= 4 && !ENTITY_DOMAIN_GENERIC_STOPWORDS.has(word));
  const town = plain(city);
  return words.length > 0 && town.length >= 3 && text.includes(` ${town} `)
    && words.every((word) => text.includes(` ${word} `) || text.includes(` ${word}s `));
}

/**
 * A row whose website was found by searching for a name is sent only when the
 * page was proved to be that business. Rows saved before the proof have none.
 */
export function websiteWasProved(row) {
  const searched = Boolean(row?.metadata?.healedWebsiteUrl) || row?.source_type === 'propublica_nonprofit';
  return !searched || row.metadata?.pageProof === true;
}

/**
 * PIPELINE 0: Missing-Website Venue Resolver (`resolveMissingPokerVenueWebsites` / `discoverMissingVenueWebsites`).
 * Resolves official public websites for active unclaimed `poker_venues` whose
 * `website` column is currently `NULL` (`website_discovery_attempted_at IS NULL` OR
 * `outreach_extractor_version < 17`). Probes up to 3 deterministic slug candidate
 * domains (`3500ms` timeout) plus Bing RSS search, saving ONLY when HTTP 200,
 * non-parked, `classifyCommercialPokerProspect`, `verifyEntityMatchesDiscoveredDomain`,
 * poker + city/state signal, and `pageIsThisVenue` all pass.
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
  const poolLimit = Math.max(90, safeBatch * 4);
  let missingRes = await supabase
    .from('poker_venues')
    .select(
      'id, name, slug, address, phone, city, state, website, venue_type, is_active, commander_enabled, is_claimed, is_suppressed, website_discovery_attempted_at, outreach_extractor_version'
    )
    .eq('is_active', true)
    .eq('commander_enabled', false)
    .eq('is_claimed', false)
    .neq('venue_type', 'series')
    .neq('venue_type', 'tour')
    .is('website', null)
    .neq('id', 1996)
    .order('website_discovery_attempted_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(poolLimit);

  if (missingRes?.error) {
    missingRes = await supabase
      .from('poker_venues')
      .select(
        'id, name, slug, address, phone, city, state, website, venue_type, is_active, commander_enabled, is_claimed, is_suppressed, website_discovery_attempted_at'
      )
      .eq('is_active', true)
      .eq('commander_enabled', false)
      .eq('is_claimed', false)
      .neq('venue_type', 'series')
      .neq('venue_type', 'tour')
      .is('website', null)
      .neq('id', 1996)
      .order('website_discovery_attempted_at', { ascending: true, nullsFirst: true })
      .order('id', { ascending: true })
      .limit(poolLimit);
  }

  const { data: rows, error } = missingRes || {};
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
        !/^zz\s+internal\s+qa/i.test(v.name.trim()) &&
        (!v.website_discovery_attempted_at ||
          Number(v.outreach_extractor_version || 0) < CURRENT_OUTREACH_EXTRACTOR_VERSION)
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

      const venueVert =
        String(venue.venue_type || '').trim().toLowerCase() === 'charity'
          ? 'charities'
          : 'poker_clubs';
      const candidateOrigins = [];
      const seenCandidateOrigins = new Set();

      for (const directOrigin of buildDeterministicVenueCandidateOrigins(venue)) {
        if (!seenCandidateOrigins.has(directOrigin)) {
          seenCandidateOrigins.add(directOrigin);
          candidateOrigins.push(directOrigin);
        }
      }

      const query = `"${venue.name.trim()}" ${venue.city || ''} ${venue.state || ''} poker`
        .replace(/\s+/g, ' ')
        .trim();
      const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;

      let searchHits = [];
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
          searchHits = parseDuckDuckGoOrBingWebResults(xml, { allowEventHosts: false });
        }
      } catch {
        searchHits = [];
      }

      for (const hit of searchHits.slice(0, 4)) {
        try {
          const hitOrigin = new URL(hit.url).origin;
          if (!seenCandidateOrigins.has(hitOrigin)) {
            seenCandidateOrigins.add(hitOrigin);
            candidateOrigins.push(hitOrigin);
          }
        } catch {
          /* skip invalid hit */
        }
      }

      for (const originUrl of candidateOrigins.slice(0, 7)) {
        const probe = await fetchPublicOrgWebsiteSafe(originUrl, {
          fetchImpl,
          timeoutMs: 3500,
        });
        if (!probe.ok || Number(probe.status || 200) !== 200 || !probe.html) continue;
        if (PARKED_OR_FOR_SALE_DOMAIN_RE.test(probe.html)) continue;

        let verifiedOrigin;
        try {
          const finalU = new URL(probe.finalUrl || originUrl);
          if (
            hostMatchesDomainList(finalU.hostname, NEWS_AND_AGGREGATOR_DOMAINS) ||
            hostMatchesDomainList(finalU.hostname, DIRECTORY_AGGREGATOR_DOMAINS) ||
            hostMatchesDomainList(finalU.hostname, PARKED_OR_OFF_TOPIC_HOSTS) ||
            hostMatchesDomainList(finalU.hostname, SPORTS_AND_ENTERTAINMENT_PORTAL_DOMAINS)
          ) {
            continue;
          }
          verifiedOrigin = finalU.origin;
        } catch {
          continue;
        }

        const prospectCheck = classifyCommercialPokerProspect({
          url: verifiedOrigin,
          html: probe.html,
          organizationName: venue.name,
          vertical: venueVert,
        });
        if (!prospectCheck.ok) continue;

        const probeTitle = extractHtmlPageTitleOrHeading(probe.html);
        if (
          !verifyEntityMatchesDiscoveredDomain(venue.name, verifiedOrigin, probeTitle, {
            city: venue.city || '',
            html: probe.html,
          })
        ) {
          continue;
        }
        if (!venueHtmlMentionsPokerAndGeo(probe.html, venue)) {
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
        outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION,
        ...(verifiedOriginUrl ? { website: verifiedOriginUrl } : {}),
      };
      await safeUpdateTableWithPhase14Fallback(supabase, 'poker_venues', 'id', venue.id, patch);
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

export const discoverMissingVenueWebsites = resolveMissingPokerVenueWebsites;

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

async function safeUpdateTableWithPhase14Fallback(supabase, tableName, matchCol, matchVal, patch) {
  try {
    const { error } = await supabase
      .from(tableName)
      .update(patch)
      .eq(matchCol, matchVal)
      .select('id');
    if (
      error &&
      (patch.outreach_extractor_version !== undefined ||
        patch.website_health_status !== undefined ||
        patch.domain_search_attempted_at !== undefined)
    ) {
      const fallbackPatch = { ...patch };
      delete fallbackPatch.outreach_extractor_version;
      delete fallbackPatch.website_health_status;
      delete fallbackPatch.domain_search_attempted_at;
      if (Object.keys(fallbackPatch).length > 0) {
        await supabase.from(tableName).update(fallbackPatch).eq(matchCol, matchVal).select('id');
      }
    }
  } catch {
    /* non-fatal update */
  }
}

function normalizeNonBlockedCrawlCandidateUrl(rawCandidate) {
  if (typeof rawCandidate !== 'string' || rawCandidate.trim().length < 5) return null;
  let url = rawCandidate.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (!isSafePublicCrawlUrl(url) || isNewsOrAggregatorUrl(url)) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (
      hostMatchesDomainList(host, DIRECTORY_AGGREGATOR_DOMAINS) ||
      hostMatchesDomainList(host, PARKED_OR_OFF_TOPIC_HOSTS)
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

async function discoverVerifiedPokerWebsiteViaBing({
  query,
  venue,
  excludeUrl = '',
  fetchImpl = globalThis.fetch,
}) {
  if (typeof fetchImpl !== 'function' || !query || !venue?.name) return null;
  let excludeRoot = '';
  try {
    excludeRoot = excludeUrl
      ? registrableDomainApprox(new URL(String(excludeUrl).trim()).hostname)
      : '';
  } catch {
    excludeRoot = '';
  }

  const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(
    String(query).replace(/\s+/g, ' ').trim()
  )}`;

  let candidates = [];
  try {
    const resp = await fetchImpl(rssUrl, {
      headers: {
        Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
        'User-Agent': CRAWLER_USER_AGENT,
      },
      signal: AbortSignal.timeout(2800),
    });
    if (resp?.ok) {
      const xml = await resp.text();
      candidates = parseDuckDuckGoOrBingWebResults(xml, { allowEventHosts: false });
    }
  } catch {
    return null;
  }

  for (const hit of candidates.slice(0, 3)) {
    let originUrl = '';
    let candHostFlat = '';
    try {
      const parsed = new URL(hit.url);
      if (excludeRoot && registrableDomainApprox(parsed.hostname) === excludeRoot) {
        continue;
      }
      if (hostMatchesDomainList(parsed.hostname, PARKED_OR_OFF_TOPIC_HOSTS)) {
        continue;
      }
      originUrl = parsed.origin;
      candHostFlat = parsed.hostname.toLowerCase().replace(/[^a-z0-9]/g, '');
    } catch {
      continue;
    }

    const probe = await fetchPublicOrgWebsiteSafe(hit.url, { fetchImpl, timeoutMs: 2600 });
    if (!probe.ok || !probe.html) continue;

    let finalOrigin = '';
    let finalHostFlat = '';
    try {
      const finalU = new URL(probe.finalUrl || originUrl);
      if (
        hostMatchesDomainList(finalU.hostname, NEWS_AND_AGGREGATOR_DOMAINS) ||
        hostMatchesDomainList(finalU.hostname, DIRECTORY_AGGREGATOR_DOMAINS) ||
        hostMatchesDomainList(finalU.hostname, PARKED_OR_OFF_TOPIC_HOSTS) ||
        (excludeRoot && registrableDomainApprox(finalU.hostname) === excludeRoot)
      ) {
        continue;
      }
      finalOrigin = finalU.origin;
      finalHostFlat = finalU.hostname.toLowerCase().replace(/[^a-z0-9]/g, '');
    } catch {
      continue;
    }

    if (!isLikelyValidPokerVenueHomepage(probe.html, probe.finalUrl || finalOrigin, venue.name)) {
      continue;
    }
    // One shared word is not proof. On 2026-12-31 "action" gave an Oregon card
    // house a sports news site, and that site's address was queued for an email.
    if (!pageIsThisVenue(probe.html, venue)) continue;

    return {
      originUrl: finalOrigin,
      crawlUrl: probe.finalUrl || hit.url,
    };
  }

  return null;
}

/**
 * PIPELINE 1: Priority-Tiered Autonomous Website Crawler for Unclaimed Active `poker_venues`.
 * - Auto-detects dead (`404`/`410`/DNS), parked, or off-topic websites (`isLikelyValidPokerVenueHomepage`),
 *   stamps `website_health_status`, and self-heals via Bing RSS official-website discovery (`#3`).
 * - Extracts contacts from SPA JSON, expanded subpages, `venue_daily_tournaments.structure_sheet_url`
 *   `.pdf` sheets (`#2`), and secondary public Facebook pages (`#6`).
 * - Stamps `outreach_extractor_version: 14` (`CURRENT_OUTREACH_EXTRACTOR_VERSION`).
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
    return {
      scanned: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      phoneOnlyCapturedCount: 0,
      healedWebsitesCount: 0,
      facebookRescuedCount: 0,
      pdfEmailsExtractedCount: 0,
      items: [],
    };
  }

  const safeBatch = Math.max(1, Math.min(25, Number(batchSize) || 10));
  const primaryVenueCols =
    'id, name, slug, address, city, state, website, email, phone, social_links, contact_form_url, venue_type, poker_tables, commander_enabled, is_claimed, is_suppressed, last_outreach_crawled_at, outreach_email_source, outreach_extractor_version, website_health_status';
  const fallbackVenueCols =
    'id, name, slug, address, city, state, website, email, phone, social_links, contact_form_url, venue_type, poker_tables, commander_enabled, is_claimed, is_suppressed, last_outreach_crawled_at, outreach_email_source';

  const isEligibleUncrawledVenueRow = (v) => {
    if (
      !v ||
      v.is_suppressed === true ||
      typeof v.website !== 'string' ||
      v.website.trim().length <= 4 ||
      /^zz\s+internal\s+qa/i.test(String(v.name || ''))
    ) {
      return false;
    }
    const prevVersion = Number(v.outreach_extractor_version || 0);
    const readAt = Date.parse(v.last_outreach_crawled_at || '');
    const dueAgain = Date.parse(nowIso) - readAt >= VENUE_CONTACT_RECHECK_DAYS * 86400000;
    if (v.last_outreach_crawled_at && prevVersion >= CURRENT_OUTREACH_EXTRACTOR_VERSION && !dueAgain) {
      return false;
    }
    return true;
  };

  const buildBaseVenueTierQuery = (cols, applyTierFilter, rowLimit) => {
    let q = supabase
      .from('poker_venues')
      .select(cols)
      // A tournament series or a tour is an event, not a business that answers mail.
      .neq('venue_type', 'series')
      .neq('venue_type', 'tour')
      .eq('is_active', true)
      .eq('commander_enabled', false)
      .eq('is_claimed', false)
      .not('website', 'is', null)
      .neq('id', 1996);
    if (typeof applyTierFilter === 'function' && typeof q?.in === 'function') {
      q = applyTierFilter(q);
    }
    return q
      .order('last_outreach_crawled_at', { ascending: true, nullsFirst: true })
      .order('id', { ascending: true })
      .limit(rowLimit);
  };

  const runVenueTierQuery = async (applyTierFilter, rowLimit = safeBatch * 3) => {
    try {
      let res = await buildBaseVenueTierQuery(primaryVenueCols, applyTierFilter, rowLimit);
      if (res?.error) {
        res = await buildBaseVenueTierQuery(fallbackVenueCols, applyTierFilter, rowLimit);
      }
      return !res?.error && Array.isArray(res?.data) ? res.data : null;
    } catch {
      return null;
    }
  };

  const seenVenueIds = new Set();
  const collectedVenues = [];
  const collectEligibleRows = (rows) => {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (!isEligibleUncrawledVenueRow(row)) continue;
      const key = row.id ?? row.website;
      if (seenVenueIds.has(key)) continue;
      seenVenueIds.add(key);
      collectedVenues.push(row);
    }
  };

  // SQL Priority Tier 1: poker_club & charity rooms first so low-ID casinos never starve the 21 charity rooms
  const tier1Rows = await runVenueTierQuery(
    // in-list: bounded 2 Tier-1 venue types (poker_club + charity)
    (q) => q.in('venue_type', ['poker_club', 'charity'].slice(0, 2)),
    safeBatch * 3
  );
  collectEligibleRows(tier1Rows);

  // Top up from Tier 2 (series / tour) ONLY when Tier 1 returns fewer than safeBatch uncrawled rows
  if (collectedVenues.length < safeBatch) {
    const tier2Rows = await runVenueTierQuery(
      // in-list: bounded 2 Tier-2 venue types (series + tour)
      (q) => q.in('venue_type', ['series', 'tour'].slice(0, 2)),
      safeBatch * 3
    );
    collectEligibleRows(tier2Rows);
  }

  // Top up from Tier 3 (casino) ONLY when Tier 1 + Tier 2 still have fewer than safeBatch uncrawled rows
  if (collectedVenues.length < safeBatch) {
    const tier3Rows = await runVenueTierQuery(
      // in-list: bounded 1 Tier-3 venue type (casino)
      (q) => q.in('venue_type', ['casino'].slice(0, 1)),
      safeBatch * 3
    );
    collectEligibleRows(tier3Rows);
  }

  // Fallback resilience for mock clients or custom venue_type rows ('card_room', 'social_club', null)
  if (collectedVenues.length < safeBatch) {
    const fallbackRows = await runVenueTierQuery(null, Math.max(40, safeBatch * 4));
    if (tier1Rows === null && fallbackRows === null) {
      return {
        scanned: 0,
        emailsExtracted: 0,
        queuedCount: 0,
        phoneOnlyCapturedCount: 0,
        healedWebsitesCount: 0,
        facebookRescuedCount: 0,
        pdfEmailsExtractedCount: 0,
        items: [],
      };
    }
    collectEligibleRows(fallbackRows);
  }

  const eligibleVenues = collectedVenues
    .sort((a, b) => {
      const aCrawled = a.last_outreach_crawled_at ? 1 : 0;
      const bCrawled = b.last_outreach_crawled_at ? 1 : 0;
      if (aCrawled !== bCrawled) return aCrawled - bCrawled;
      const prioDiff = getVenueOutreachPriority(a.venue_type) - getVenueOutreachPriority(b.venue_type);
      if (prioDiff !== 0) return prioDiff;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    })
    .slice(0, safeBatch);

  // Batch-load `venue_daily_tournaments.structure_sheet_url` PDFs for eligible venues
  const structurePdfByVenueId = new Map();
  const batchVenueIds = eligibleVenues
    .map((v) => Number(v.id))
    .filter((id) => Number.isFinite(id) && id > 0)
    .slice(0, 25);
  if (batchVenueIds.length > 0) {
    try {
      // in-list: bounded venue IDs capped at 25 for structure_sheet_url lookup
      const { data: tourneyRows } = await supabase
        .from('venue_daily_tournaments')
        .select('venue_id, structure_sheet_url')
        .in('venue_id', batchVenueIds.slice(0, 25))
        .not('structure_sheet_url', 'is', null)
        .limit(50);
      if (Array.isArray(tourneyRows)) {
        for (const tr of tourneyRows) {
          const vid = Number(tr?.venue_id);
          const sUrl = typeof tr?.structure_sheet_url === 'string' ? tr.structure_sheet_url.trim() : '';
          if (!vid || !sUrl || !isSafePublicCrawlUrl(sUrl)) continue;
          const list = structurePdfByVenueId.get(vid) || [];
          if (!list.includes(sUrl) && list.length < 2) {
            list.push(sUrl);
            structurePdfByVenueId.set(vid, list);
          }
        }
      }
    } catch {
      /* graceful fallback when mock DB lacks venue_daily_tournaments */
    }
  }

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  let phoneOnlyCapturedCount = 0;
  let healedWebsitesCount = 0;
  let facebookRescuedCount = 0;
  let pdfEmailsExtractedCount = 0;
  const items = [];

  for (let offset = 0; offset < eligibleVenues.length; offset += 5) {
    const chunk = eligibleVenues.slice(offset, offset + 5);
    const chunkResults = await Promise.all(
      chunk.map(async (venue) => {
        let rawSite = String(venue.website || '').trim();
        if (!/^https?:\/\//i.test(rawSite)) {
          rawSite = `https://${rawSite}`;
        }

        let rawHost = '';
        try {
          rawHost = new URL(rawSite).hostname.toLowerCase();
        } catch {
          rawHost = '';
        }
        const isKnownOffTopicStoredHost = Boolean(
          rawHost && hostMatchesDomainList(rawHost, PARKED_OR_OFF_TOPIC_HOSTS)
        );

        const savedMethod = String(venue.outreach_email_source || '').replace(/^auto_crawler:/, '');
        const existingEmail =
          !isKnownOffTopicStoredHost &&
          typeof venue.email === 'string' &&
          isEligibleScrapedOutreachEmail(venue.email, { sourceMethod: 'mailto' }) &&
          isAttributableOutreachEmail(venue.email, {
            websiteUrl: rawSite,
            organizationName: venue.name,
            sourceMethod: savedMethod || 'mailto',
          })
            ? venue.email.trim().toLowerCase()
            : null;
        let staleAutoEmail = Boolean(venue.email && venue.outreach_email_source && !existingEmail);

        let validExistingEmail = existingEmail;
        if (validExistingEmail && (dnsResolver !== null || !isMockedFetchImpl(fetchImpl))) {
          const mxCheck = await verifyEmailDomainMxRecords(validExistingEmail, {
            dnsResolver,
            adm: supabase,
          });
          if (!mxCheck.valid) validExistingEmail = null;
        }
        // An address that came back, or asked us to stop, is not this room's contact.
        if (validExistingEmail && (await readRefusedEmails(supabase, [validExistingEmail])).size > 0) {
          validExistingEmail = null;
          staleAutoEmail = true;
        }
        // A known email used to mean the website was never opened again, so a
        // closing notice on it could not be seen.
        const savedEmailHomepage =
          validExistingEmail && venue.last_outreach_crawled_at
            ? await fetchPublicOrgWebsiteSafe(rawSite, { fetchImpl, timeoutMs: 2800 }).catch(() => null)
            : null;

        let activeSiteUrl = rawSite;
        let healedWebsiteUrl = null;
        let websiteHealthStatus = 'verified_poker';
        let rescuedViaFacebook = false;
        let extractedViaPdf = false;

        let crawled = validExistingEmail
          ? {
              ok: true,
              httpStatus: 200,
              homepageHtml: savedEmailHomepage?.ok ? savedEmailHomepage.html || '' : '',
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
          : isKnownOffTopicStoredHost
            ? {
                ok: false,
                httpStatus: 200,
                homepageHtml: '',
                finalUrl: rawSite,
                primaryEmail: null,
                primaryEmailMethod: null,
                alternateEmails: [],
                mxVerified: false,
                phoneE164: null,
                facebookUrl: null,
                instagramUrl: null,
                contactFormUrl: null,
              }
            : await crawlWebsiteForVerifiedContacts(rawSite, {
                fetchImpl,
                dnsResolver,
                adm: supabase,
                organizationName: venue.name,
                timeoutMs: 2800,
                followContactPages: true,
              });

        const failedHttpOrDns = !validExistingEmail && !crawled.ok;
        // A social page shows a robot little or nothing, so its words cannot prove
        // that it is the wrong page.
        const failedHomepageValidity =
          !validExistingEmail &&
          !hostMatchesDomainList(rawHost, SOCIAL_PROFILE_DOMAINS) &&
          (isKnownOffTopicStoredHost ||
            (crawled.ok &&
              !isLikelyValidPokerVenueHomepage(
                crawled.homepageHtml,
                crawled.finalUrl || rawSite,
                venue.name
              )));

        // Refused, slow or failing is not gone. On 2027-01-01 ninety-six rooms, the
        // Bellagio, Borgata and every Hollywood casino among them, were marked dead
        // because their websites turn robots away, and a website marked dead may be
        // replaced. Only a missing page or a name that no longer exists is gone.
        const gone = [404, 410].includes(crawled.httpStatus) || crawled.error === 'ENOTFOUND';
        if (failedHttpOrDns && !gone) {
          websiteHealthStatus = venue.website_health_status === 'verified_poker' ? 'verified_poker' : 'unreachable';
        } else if (failedHttpOrDns || failedHomepageValidity) {
          const isParkedPage =
            failedHttpOrDns || PARKED_OR_FOR_SALE_DOMAIN_RE.test(crawled.homepageHtml || '');
          websiteHealthStatus = isParkedPage ? 'dead_or_parked' : 'healed_off_topic';
          staleAutoEmail = Boolean(venue.email);
          // Discard any contacts lifted from a dead/parked/off-topic homepage
          crawled = {
            ok: false,
            httpStatus: crawled.httpStatus || 0,
            homepageHtml: '',
            finalUrl: rawSite,
            primaryEmail: null,
            primaryEmailMethod: null,
            alternateEmails: [],
            mxVerified: false,
            phoneE164: null,
            facebookUrl: null,
            instagramUrl: null,
            contactFormUrl: null,
          };

          // Immediate Bing RSS official-website self-heal (#3)
          const healQuery = `"${String(venue.name || '').trim()}" "${venue.city || ''}" "${venue.state || ''}" poker`
            .replace(/\s+/g, ' ')
            .trim();
          // A city or state is enough to find a missing link, never to replace a saved one.
          // Nor does one bad answer: a site that worked last time is replaced only
          // when it fails two readings in a row.
          const workedLastTime = Boolean(venue.last_outreach_crawled_at) && venue.website_health_status === 'verified_poker';
          const healed = !workedLastTime && (venue.phone || venue.address) && await discoverVerifiedPokerWebsiteViaBing({
            query: healQuery,
            venue,
            excludeUrl: rawSite,
            fetchImpl,
          });
          if (healed?.originUrl) {
            healedWebsiteUrl = healed.originUrl;
            activeSiteUrl = healed.originUrl;
            websiteHealthStatus = 'verified_poker';
            crawled = await crawlWebsiteForVerifiedContacts(healed.crawlUrl || healed.originUrl, {
              fetchImpl,
              dnsResolver,
              adm: supabase,
              organizationName: venue.name,
              timeoutMs: 2800,
              followContactPages: true,
            });
          }
        }

        // Secondary PDF structure_sheet_url fallback (#2)
        if (!crawled?.primaryEmail && websiteHealthStatus === 'verified_poker') {
          const venuePdfUrls = structurePdfByVenueId.get(Number(venue.id)) || [];
          let activeHost = '';
          try {
            activeHost = new URL(crawled?.finalUrl || activeSiteUrl).hostname.toLowerCase();
          } catch {
            activeHost = '';
          }
          for (const pdfUrl of venuePdfUrls.slice(0, 2)) {
            const pdfEmails = await extractAttributableEmailsFromPdfUrl(pdfUrl, {
              websiteUrl: crawled?.finalUrl || activeSiteUrl,
              organizationName: venue.name,
              fetchImpl,
              timeoutMs: 2800,
            });
            if (pdfEmails.length > 0) {
              const validPdf = await filterEmailsByMxValidity(
                pdfEmails.map((email) => ({
                  email,
                  score: scoreCandidateEmail(email, {
                    pageHost: activeHost,
                    sourceMethod: 'pdf_structure',
                  }),
                  sourceMethod: 'pdf_structure',
                })),
                { dnsResolver, fetchImpl, adm: supabase }
              );
              if (validPdf.length > 0) {
                crawled = {
                  ...crawled,
                  primaryEmail: validPdf[0].email,
                  primaryEmailMethod: 'pdf_structure',
                  alternateEmails: validPdf.slice(1, 5).map((c) => c.email),
                  mxVerified: true,
                };
                extractedViaPdf = true;
                break;
              }
            }
          }
        }

        // Secondary Public Facebook Page Contact Rescue (#6)
        const existingSocialObj =
          venue.social_links &&
          typeof venue.social_links === 'object' &&
          !Array.isArray(venue.social_links)
            ? venue.social_links
            : {};
        const candidateFbUrl = crawled?.facebookUrl || existingSocialObj.facebook || null;
        if (
          !crawled?.primaryEmail &&
          websiteHealthStatus === 'verified_poker' &&
          candidateFbUrl
        ) {
          const fbRescued = await rescueVenueContactFromPublicFacebookPage(candidateFbUrl, {
            venueWebsiteUrl: crawled?.finalUrl || activeSiteUrl,
            venueName: venue.name,
            fetchImpl,
          });
          if (fbRescued.emails.length > 0) {
            let activeHost = '';
            try {
              activeHost = new URL(crawled?.finalUrl || activeSiteUrl).hostname.toLowerCase();
            } catch {
              activeHost = '';
            }
            const validFb = await filterEmailsByMxValidity(
              fbRescued.emails.map((email) => ({
                email,
                score: scoreCandidateEmail(email, {
                  pageHost: activeHost,
                  sourceMethod: 'facebook_page_rescue',
                }),
                sourceMethod: 'facebook_page_rescue',
              })),
              { dnsResolver, fetchImpl, adm: supabase }
            );
            if (validFb.length > 0) {
              crawled = {
                ...crawled,
                facebookUrl: fbRescued.facebookUrl || crawled?.facebookUrl || null,
                primaryEmail: validFb[0].email,
                primaryEmailMethod: 'facebook_page_rescue',
                alternateEmails: validFb.slice(1, 5).map((c) => c.email),
                mxVerified: true,
              };
              rescuedViaFacebook = true;
            }
          }
        }

        return {
          venue,
          rawSite: activeSiteUrl,
          healedWebsiteUrl,
          websiteHealthStatus,
          rescuedViaFacebook,
          extractedViaPdf,
          crawled,
          staleAutoEmail,
        };
      })
    );

    for (const {
      venue,
      rawSite,
      healedWebsiteUrl,
      websiteHealthStatus,
      rescuedViaFacebook,
      extractedViaPdf,
      crawled,
      staleAutoEmail,
    } of chunkResults) {
      scanned += 1;
      if (healedWebsiteUrl) healedWebsitesCount += 1;
      if (rescuedViaFacebook) facebookRescuedCount += 1;
      if (extractedViaPdf) pdfEmailsExtractedCount += 1;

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

      const venueHygiene = classifyVenueDirectoryHygiene({
        httpStatus: crawled?.httpStatus ?? null,
        html: crawled?.homepageHtml || '',
        title: extractHtmlPageTitleOrHeading(crawled?.homepageHtml || ''),
        mxReason: crawled?.mxReason || '',
      });
      const effectiveWebsiteHealthStatus =
        venueHygiene.status === 'permanently_closed'
          ? 'permanently_closed'
          : websiteHealthStatus;

      if (!dryRun) {
        const venuePatch = {
          last_outreach_crawled_at: nowIso,
          outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION,
          website_health_status: effectiveWebsiteHealthStatus,
          ...(healedWebsiteUrl ? { website: healedWebsiteUrl } : {}),
          ...(staleAutoEmail && !foundEmail ? { email: null, outreach_email_source: null } : {}),
          ...(foundEmail && (!venue.email || staleAutoEmail) && !venueHygiene.excludeFromOutreach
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
        await safeUpdateTableWithPhase14Fallback(
          supabase,
          'poker_venues',
          'id',
          venue.id,
          venuePatch
        );
      }

      if (venueHygiene.excludeFromOutreach) {
        continue;
      }

      if (!foundEmail) {
        if (!dryRun && foundPhone && websiteHealthStatus === 'verified_poker') {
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
      const effectiveSourceType = rescuedViaFacebook
        ? 'facebook_page_rescue'
        : 'poker_venue_website';
      const canonicalVenueSite = crawled.finalUrl || rawSite;
      const venueDomEvidence = buildScrapedEmailDomEvidence({
        email: foundEmail,
        html: crawled.primaryEmailSourceHtml || crawled.homepageHtml || '',
        sourceUrl: rescuedViaFacebook
          ? mergedSocialLinks.facebook || canonicalVenueSite
          : crawled.primaryEmailSourceUrl || canonicalVenueSite,
        canonicalWebsite: canonicalVenueSite,
        sourceMethod: crawled.primaryEmailMethod || 'website',
        verifiedAt: nowIso,
      });
      const venuePeakCrunch = detectPeakFloorCrunchSignal({
        venue,
        pageText: crawled.homepageHtml
          ? extractVisibleTextAndMetaFromHtml(crawled.homepageHtml).slice(0, 6000)
          : '',
      });

      if (dryRun) {
        items.push({
          venueId: venue.id,
          name: venue.name,
          email: foundEmail,
          alternateEmails: crawled.alternateEmails || [],
          vertical: targetVertical,
          venueType: normalizedVenueType,
          sourceType: effectiveSourceType,
          website: canonicalVenueSite,
          websiteHealthStatus: effectiveWebsiteHealthStatus,
          domEvidence: venueDomEvidence,
          directoryHygiene: venueHygiene,
          peakFloorCrunch: venuePeakCrunch,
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
        sourceType: effectiveSourceType,
        sourceUrl: rescuedViaFacebook
          ? mergedSocialLinks.facebook || canonicalVenueSite
          : canonicalVenueSite,
        websiteUrl: canonicalVenueSite,
        venueId: venue.id,
        venueSlug: venue.slug || null,
        city: venue.city || crawled.city || null,
        state: venue.state || crawled.state || null,
        whaleScore: Math.min(96, 82 + Math.min(14, Number(venue.poker_tables || 0))),
        extraMetadata: {
          venueType: normalizedVenueType,
          pokerTables: Number(venue.poker_tables || 0) || null,
          extractionMethod: crawled.primaryEmailMethod || 'website',
          websiteHealthStatus: effectiveWebsiteHealthStatus,
          domEvidence: venueDomEvidence,
          directoryHygiene: venueHygiene,
          ...(venuePeakCrunch.trigger !== 'none' ? { peakFloorCrunch: venuePeakCrunch } : {}),
          ...(healedWebsiteUrl ? { healedWebsiteUrl, pageProof: true } : {}),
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
    phoneOnlyCapturedCount,
    healedWebsitesCount,
    facebookRescuedCount,
    pdfEmailsExtractedCount,
    items,
  };
}

export const PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION = 22;

/**
 * First-Party `poker_venues` Deep Contact Backfill Engine (`backfillUnqueuedPokerVenues` — Phase 24 Item 9):
 *  - Selects active, unsuppressed `poker_venues` (`is_active = true`, `is_suppressed = false`,
 *    `id <> 1996`, `canonical_venue_id IS NULL`, non-empty `website`, non-series/tour) that
 *    currently have NO row in `growth_auto_outreach_queue`.
 *  - Prioritizes `last_outreach_crawled_at IS NULL` first (then oldest crawled), ordered by
 *    `poker_tables DESC NULLS LAST`.
 *  - Crawls homepage + `/contact` + `/about` (plus direct `poker_venues.email` and public
 *    Facebook/bio URLs in `social_links`), enforcing SSRF validation, single-shared-word
 *    entity/domain disambiguation, closed-room hygiene, non-decision-maker prefix filtering,
 *    DNS MX verification, and `A+`/`B`/`C` `domainConfidenceTier` + `domEvidenceSnippet`.
 *  - Inserts qualified rooms into `growth_auto_outreach_queue` as `outreach_status = 'queued'`
 *    (`source_type = 'poker_venue_website'`) with personalized `/preview/<slug>?outreach=...`,
 *    Club JAQK `https://commander.smarter.poker/commander/tables?demo=jaqk&fast=1&role=owner&...`,
 *    and `/club-commander/book?...` links, and stamps `last_outreach_crawled_at = nowIso` +
 *    `outreach_extractor_version = 22` so consecutive runs advance through all 460 rooms.
 */
export async function backfillUnqueuedPokerVenues(
  supabase,
  {
    maxVenues = 25,
    fetchImpl = globalThis.fetch,
    verifyMxImpl = null,
    dnsResolver = null,
    dryRun = false,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return {
      ok: false,
      scanned: 0,
      emailsExtracted: 0,
      queuedCount: 0,
      disqualifiedCount: 0,
      cursorStampedCount: 0,
      extractorVersion: PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION,
      items: [],
    };
  }

  const safeMax = Math.max(1, Math.min(50, Number(maxVenues) || 25));

  // 1. Load all `venue_id`s already present in `growth_auto_outreach_queue`
  const queuedVenueIds = new Set();
  try {
    const qRes = await supabase
      .from('growth_auto_outreach_queue')
      .select('venue_id')
      .not('venue_id', 'is', null)
      .limit(4000);
    if (!qRes?.error && Array.isArray(qRes?.data)) {
      for (const r of qRes.data) {
        const vid = Number(r?.venue_id);
        if (Number.isFinite(vid) && vid > 0) queuedVenueIds.add(vid);
      }
    }
  } catch {
    /* non-fatal on lightweight mocks */
  }

  // 2. Load candidate active, unsuppressed, canonical `poker_venues` with websites
  const venueTypeField = 'venue_type';
  const primaryCols =
    'id, name, slug, city, state, address, phone, website, email, social_links, contact_form_url, venue_type, poker_tables, canonical_venue_id, is_active, is_suppressed, is_claimed, commander_enabled, last_outreach_crawled_at, outreach_email_source, outreach_extractor_version, website_health_status';
  const fallbackCols =
    'id, name, slug, city, state, address, phone, website, email, social_links, contact_form_url, venue_type, poker_tables, is_active, is_suppressed, is_claimed, commander_enabled, last_outreach_crawled_at, outreach_email_source, outreach_extractor_version, website_health_status';

  const runCandidateQuery = async (cols, includeCanonicalFilter) => {
    let q = supabase
      .from('poker_venues')
      .select(cols)
      .eq('is_active', true)
      .eq('is_suppressed', false)
      .neq(venueTypeField, 'series')
      .neq(venueTypeField, 'tour')
      .not('website', 'is', null)
      .neq('id', 1996);
    if (includeCanonicalFilter && typeof q?.is === 'function') {
      q = q.is('canonical_venue_id', null);
    }
    if (typeof q?.order === 'function') {
      q = q
        .order('last_outreach_crawled_at', { ascending: true, nullsFirst: true })
        .order('poker_tables', { ascending: false, nullsFirst: false })
        .order('id', { ascending: true });
    }
    return typeof q?.limit === 'function' ? await q.limit(Math.max(200, safeMax * 8)) : await q;
  };

  let venueRes = null;
  try {
    venueRes = await runCandidateQuery(primaryCols, true);
    if (venueRes?.error) {
      venueRes = await runCandidateQuery(fallbackCols, false);
    }
  } catch {
    try {
      venueRes = await runCandidateQuery(fallbackCols, false);
    } catch {
      venueRes = null;
    }
  }

  const rawRows = !venueRes?.error && Array.isArray(venueRes?.data) ? venueRes.data : [];
  const nowMs = Number.isFinite(Date.parse(nowIso)) ? Date.parse(nowIso) : Date.now();

  const eligibleCandidates = rawRows
    .filter((v) => {
      if (!v || typeof v !== 'object') return false;
      const vid = Number(v.id);
      if (!Number.isFinite(vid) || vid <= 0 || vid === 1996) return false;
      if (queuedVenueIds.has(vid)) return false;
      if (v.is_active === false || v.is_suppressed === true) return false;
      if (v.canonical_venue_id !== null && v.canonical_venue_id !== undefined) return false;
      const vType = String(v.venue_type || '').trim().toLowerCase();
      if (vType === 'series' || vType === 'tour') return false;
      if (typeof v.website !== 'string' || v.website.trim().length <= 4) return false;
      if (/^zz\s+internal\s+qa/i.test(String(v.name || '').trim())) return false;

      const prevVer = Number(v.outreach_extractor_version || 0);
      const crawledMs = v.last_outreach_crawled_at ? Date.parse(String(v.last_outreach_crawled_at)) : NaN;
      const dueRecheck =
        !Number.isFinite(crawledMs) || nowMs - crawledMs >= VENUE_CONTACT_RECHECK_DAYS * 86400000;
      if (Number.isFinite(crawledMs) && prevVer >= PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION && !dueRecheck) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aUncrawled = a.last_outreach_crawled_at ? 1 : 0;
      const bUncrawled = b.last_outreach_crawled_at ? 1 : 0;
      if (aUncrawled !== bUncrawled) return aUncrawled - bUncrawled;
      if (a.last_outreach_crawled_at && b.last_outreach_crawled_at) {
        const aMs = Date.parse(String(a.last_outreach_crawled_at)) || 0;
        const bMs = Date.parse(String(b.last_outreach_crawled_at)) || 0;
        if (aMs !== bMs) return aMs - bMs;
      }
      const aTables = Number(a.poker_tables) > 0 ? Number(a.poker_tables) : -1;
      const bTables = Number(b.poker_tables) > 0 ? Number(b.poker_tables) : -1;
      if (bTables !== aTables) return bTables - aTables;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    })
    .slice(0, safeMax);

  const checkMx = async (candidateEmail) => {
    if (typeof verifyMxImpl === 'function') {
      const res = await Promise.resolve(verifyMxImpl(candidateEmail, { adm: supabase, fetchImpl })).catch(
        () => ({ valid: false, reason: 'mx_check_error' })
      );
      return res && typeof res === 'object' ? res : { valid: Boolean(res) };
    }
    return await verifyEmailDomainMxRecords(candidateEmail, {
      dnsResolver,
      adm: supabase,
    });
  };

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  let disqualifiedCount = 0;
  let cursorStampedCount = 0;
  const items = [];

  for (const venue of eligibleCandidates) {
    scanned += 1;
    let rawSite = String(venue.website || '').trim();
    if (!/^https?:\/\//i.test(rawSite)) {
      rawSite = `https://${rawSite}`;
    }

    const stampVenueCursor = async (extraPatch = {}) => {
      if (dryRun) return;
      await safeUpdateTableWithPhase14Fallback(supabase, 'poker_venues', 'id', venue.id, {
        last_outreach_crawled_at: nowIso,
        outreach_extractor_version: PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION,
        ...extraPatch,
      });
      cursorStampedCount += 1;
    };

    if (!isSafePublicCrawlUrl(rawSite) || isNewsOrAggregatorUrl(rawSite)) {
      disqualifiedCount += 1;
      await stampVenueCursor({ website_health_status: 'healed_off_topic' });
      continue;
    }

    let rawHost = '';
    try {
      rawHost = new URL(rawSite).hostname.toLowerCase();
    } catch {
      rawHost = '';
    }
    if (
      !rawHost ||
      hostMatchesDomainList(rawHost, PARKED_OR_OFF_TOPIC_HOSTS) ||
      hostMatchesDomainList(rawHost, SPORTS_AND_ENTERTAINMENT_PORTAL_DOMAINS) ||
      hostMatchesDomainList(rawHost, DIRECTORY_AGGREGATOR_DOMAINS)
    ) {
      disqualifiedCount += 1;
      await stampVenueCursor({ website_health_status: 'dead_or_parked' });
      continue;
    }

    // Crawl homepage + /contact + /about
    let crawled = await crawlWebsiteForVerifiedContacts(rawSite, {
      fetchImpl,
      dnsResolver,
      adm: supabase,
      organizationName: venue.name,
      timeoutMs: 2800,
      followContactPages: true,
    });

    const canonicalSite = crawled?.finalUrl || rawSite;
    const pageTitle = extractHtmlPageTitleOrHeading(crawled?.homepageHtml || '');
    const hygiene = classifyVenueDirectoryHygiene({
      httpStatus: crawled?.httpStatus ?? null,
      html: crawled?.homepageHtml || '',
      title: pageTitle,
      mxReason: crawled?.mxReason || '',
    });

    const isGone = [404, 410].includes(Number(crawled?.httpStatus)) || crawled?.error === 'ENOTFOUND';
    const failedHomepage =
      crawled?.ok &&
      !hostMatchesDomainList(rawHost, SOCIAL_PROFILE_DOMAINS) &&
      !isLikelyValidPokerVenueHomepage(crawled.homepageHtml, canonicalSite, venue.name);

    const failedEntityDisambiguation =
      !hostMatchesDomainList(rawHost, SOCIAL_PROFILE_DOMAINS) &&
      !verifyEntityMatchesDiscoveredDomain(venue.name, canonicalSite, {
        title: pageTitle || venue.name || '',
        html: crawled?.homepageHtml || '',
        city: venue.city || '',
      });

    if (hygiene.excludeFromOutreach || isGone || failedHomepage || failedEntityDisambiguation) {
      disqualifiedCount += 1;
      const nextHealth =
        hygiene.status === 'permanently_closed'
          ? 'permanently_closed'
          : isGone || hygiene.status === 'suspect_parked' || hygiene.status === 'dead_domain'
            ? 'dead_or_parked'
            : 'healed_off_topic';
      await stampVenueCursor({ website_health_status: nextHealth });
      continue;
    }

    // Check direct stored `poker_venues.email` if present and eligible
    let chosenEmail = null;
    let chosenMethod = null;
    const candidateAlternates = [];

    const savedMethod = String(venue.outreach_email_source || '').replace(/^auto_crawler:/, '') || 'mailto';
    const storedEmail = typeof venue.email === 'string' ? venue.email.trim().toLowerCase() : '';
    if (
      storedEmail &&
      !isBlockedDepartmentEmailLocalPart(storedEmail.split('@')[0]) &&
      isEligibleScrapedOutreachEmail(storedEmail, { sourceMethod: savedMethod }) &&
      isAttributableOutreachEmail(storedEmail, {
        websiteUrl: canonicalSite,
        organizationName: venue.name,
        sourceMethod: savedMethod,
      })
    ) {
      const refused = await readRefusedEmails(supabase, [storedEmail]);
      if (refused.size === 0) {
        const mxRes = await checkMx(storedEmail);
        if (mxRes?.valid !== false) {
          chosenEmail = storedEmail;
          chosenMethod = savedMethod;
        }
      }
    }

    // Evaluate crawled homepage + /contact + /about emails
    const crawledEmails = [
      ...(crawled?.primaryEmail ? [crawled.primaryEmail] : []),
      ...(Array.isArray(crawled?.alternateEmails) ? crawled.alternateEmails : []),
    ];
    for (const rawCand of crawledEmails) {
      const cand = String(rawCand || '').trim().toLowerCase();
      if (!cand || cand === chosenEmail) continue;
      if (isBlockedDepartmentEmailLocalPart(cand.split('@')[0])) continue;
      const method = cand === crawled?.primaryEmail ? crawled?.primaryEmailMethod || 'mailto' : 'mailto';
      if (!isEligibleScrapedOutreachEmail(cand, { sourceMethod: method })) continue;
      if (
        !isAttributableOutreachEmail(cand, {
          websiteUrl: canonicalSite,
          organizationName: venue.name,
          sourceMethod: method,
        })
      ) {
        continue;
      }
      const refused = await readRefusedEmails(supabase, [cand]);
      if (refused.size > 0) continue;
      const mxRes = await checkMx(cand);
      if (mxRes?.valid === false) continue;
      if (!chosenEmail) {
        chosenEmail = cand;
        chosenMethod = method;
      } else if (!candidateAlternates.includes(cand) && candidateAlternates.length < 4) {
        candidateAlternates.push(cand);
      }
    }

    // Fallback: inspect public Facebook / social bio URLs in `social_links` when safe & public
    const socialObj =
      venue.social_links && typeof venue.social_links === 'object' && !Array.isArray(venue.social_links)
        ? venue.social_links
        : {};
    const fbCandidate = crawled?.facebookUrl || socialObj.facebook || socialObj.facebookUrl || null;
    if (!chosenEmail && fbCandidate && isSafePublicCrawlUrl(fbCandidate)) {
      const fbRescued = await rescueVenueContactFromPublicFacebookPage(fbCandidate, {
        venueWebsiteUrl: canonicalSite,
        venueName: venue.name,
        fetchImpl,
      }).catch(() => ({ emails: [] }));
      for (const rawFbEmail of Array.isArray(fbRescued?.emails) ? fbRescued.emails : []) {
        const cand = String(rawFbEmail || '').trim().toLowerCase();
        if (!cand || isBlockedDepartmentEmailLocalPart(cand.split('@')[0])) continue;
        if (!isEligibleScrapedOutreachEmail(cand, { sourceMethod: 'facebook_page_rescue' })) continue;
        if (
          !isAttributableOutreachEmail(cand, {
            websiteUrl: canonicalSite,
            organizationName: venue.name,
            sourceMethod: 'facebook_page_rescue',
          })
        ) {
          continue;
        }
        const refused = await readRefusedEmails(supabase, [cand]);
        if (refused.size > 0) continue;
        const mxRes = await checkMx(cand);
        if (mxRes?.valid === false) continue;
        chosenEmail = cand;
        chosenMethod = 'facebook_page_rescue';
        break;
      }
    }

    const foundPhone = crawled?.phoneE164 || normalizePhoneE164(venue.phone || '') || null;
    const mergedSocialLinks = {
      ...socialObj,
      ...(crawled?.facebookUrl ? { facebook: crawled.facebookUrl } : {}),
      ...(crawled?.instagramUrl ? { instagram: crawled.instagramUrl } : {}),
    };
    const healthToStamp = crawled?.ok || chosenEmail ? 'verified_poker' : 'unreachable';

    await stampVenueCursor({
      website_health_status: healthToStamp,
      ...(chosenEmail && !venue.email
        ? { email: chosenEmail, outreach_email_source: `auto_crawler:${chosenMethod || 'website'}` }
        : {}),
      ...(foundPhone && !venue.phone ? { phone: foundPhone } : {}),
      ...(crawled?.contactFormUrl && !venue.contact_form_url
        ? { contact_form_url: sanitizeHttpUrl(crawled.contactFormUrl, 500) }
        : {}),
      ...(Object.keys(mergedSocialLinks).length > 0 ? { social_links: mergedSocialLinks } : {}),
    });

    if (!chosenEmail) {
      continue;
    }

    emailsExtracted += 1;
    const normalizedVenueType = String(venue.venue_type || 'poker_club').trim().toLowerCase() || 'poker_club';
    const targetVertical = normalizedVenueType === 'charity' ? 'charities' : 'poker_clubs';
    const domEvidence = buildScrapedEmailDomEvidence({
      email: chosenEmail,
      html: crawled?.primaryEmailSourceHtml || crawled?.homepageHtml || '',
      sourceUrl: crawled?.primaryEmailSourceUrl || canonicalSite,
      canonicalWebsite: canonicalSite,
      sourceMethod: chosenMethod || 'website',
      verifiedAt: nowIso,
    });
    const prospectTimezone = resolveProspectTimezoneFromState(venue.state);
    const cleanOrg = String(venue.name || 'Poker Room').trim().slice(0, 140);
    const tablesCount = Number(venue.poker_tables) > 0 ? Math.round(Number(venue.poker_tables)) : null;
    const cleanSlug =
      String(venue.slug || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '') ||
      cleanOrg
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);

    if (dryRun) {
      items.push({
        venueId: venue.id,
        name: cleanOrg,
        email: chosenEmail,
        alternateEmails: candidateAlternates,
        vertical: targetVertical,
        sourceType: 'poker_venue_website',
        prospectTimezone,
        domainConfidenceTier: domEvidence.confidenceTier,
        domEvidenceSnippet: domEvidence.snippet,
        dryRun: true,
      });
      continue;
    }

    const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
      email: chosenEmail,
      alternateEmails: candidateAlternates,
      mxVerified: true,
      socialLinks: Object.keys(mergedSocialLinks).length > 0 ? mergedSocialLinks : null,
      contactFormUrl: crawled?.contactFormUrl || venue.contact_form_url || null,
      phoneE164: foundPhone,
      prospectName: `${cleanOrg} Poker Room`,
      organizationName: cleanOrg,
      vertical: targetVertical,
      sourceType: 'poker_venue_website',
      sourceUrl: crawled?.primaryEmailSourceUrl || canonicalSite,
      websiteUrl: canonicalSite,
      venueId: venue.id,
      venueSlug: cleanSlug || null,
      city: venue.city || crawled?.city || null,
      state: venue.state || crawled?.state || null,
      prospectTimezone,
      whaleScore: Math.min(97, 84 + Math.min(13, tablesCount || 0)),
      extraMetadata: {
        venueType: normalizedVenueType,
        pokerTables: tablesCount,
        extractionMethod: chosenMethod || 'website',
        extractorVersion: PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION,
        websiteHealthStatus: healthToStamp,
        domainConfidenceTier: domEvidence.confidenceTier,
        domEvidenceSnippet: domEvidence.snippet,
        domEvidence,
        directoryHygiene: hygiene,
      },
      nowIso,
    });

    if (enq?.queued && enq.queueId && enq.trackingToken) {
      const tok = enq.trackingToken;
      const previewUrl = cleanSlug
        ? `${SITE_ORIGIN}/preview/${encodeURIComponent(cleanSlug)}?outreach=${encodeURIComponent(tok)}`
        : `${SITE_ORIGIN}/commander/demo?org=${encodeURIComponent(cleanOrg)}&outreach=${encodeURIComponent(tok)}`;
      const jaqkParams = new URLSearchParams({
        demo: 'jaqk',
        fast: '1',
        role: 'owner',
        org: cleanOrg,
        outreach: tok,
      });
      if (venue.city) jaqkParams.set('city', String(venue.city).trim());
      if (venue.state) jaqkParams.set('state', String(venue.state).trim());
      if (tablesCount) jaqkParams.set('tables', String(tablesCount));
      const clubJaqkUrl = `https://commander.smarter.poker/commander/tables?${jaqkParams.toString()}`;

      const bookParams = new URLSearchParams({
        org: cleanOrg,
        email: chosenEmail,
        tz: prospectTimezone,
        outreach: tok,
      });
      if (venue.city) bookParams.set('city', String(venue.city).trim());
      if (venue.state) bookParams.set('state', String(venue.state).trim());
      if (tablesCount) bookParams.set('tables', String(tablesCount));
      const setupBookUrl = `${SITE_ORIGIN}/club-commander/book?${bookParams.toString()}`;

      await Promise.resolve(
        supabase
          .from('growth_auto_outreach_queue')
          .update({
            source_type: 'poker_venue_website',
            outreach_status: 'queued',
            prospect_timezone: prospectTimezone,
            prebuilt_asset_url: previewUrl,
            demo_url: clubJaqkUrl,
            metadata: {
              tableCode: enq.tableCode || null,
              venueSlug: cleanSlug || null,
              venueType: normalizedVenueType,
              pokerTables: tablesCount,
              extractionMethod: chosenMethod || 'website',
              extractorVersion: PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION,
              websiteHealthStatus: healthToStamp,
              domainConfidenceTier: domEvidence.confidenceTier,
              domEvidenceSnippet: domEvidence.snippet,
              domEvidence,
              directoryHygiene: hygiene,
              previewUrl,
              clubJaqkDemoUrl: clubJaqkUrl,
              setupBookingUrl: setupBookUrl,
            },
            updated_at: nowIso,
          })
          .eq('id', enq.queueId)
          .select('id')
      ).catch(() => null);

      queuedCount += 1;
      items.push({
        ...enq,
        previewUrl,
        clubJaqkDemoUrl: clubJaqkUrl,
        setupBookingUrl: setupBookUrl,
        domainConfidenceTier: domEvidence.confidenceTier,
        domEvidenceSnippet: domEvidence.snippet,
      });
    } else if (enq?.queued) {
      queuedCount += 1;
      items.push(enq);
    }
  }

  return {
    ok: true,
    dryRun: Boolean(dryRun),
    scanned,
    emailsExtracted,
    queuedCount,
    disqualifiedCount,
    cursorStampedCount,
    extractorVersion: PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION,
    items,
  };
}

function buildZeroEmailVenueContactPacket(
  venue,
  { targetVertical = 'poker_clubs', normalizedSite = '', nowIso = new Date().toISOString() } = {}
) {
  const cleanOrg = sanitizeProspectOrganizationName(venue?.name, '', normalizedSite);
  const tables = Number(venue?.poker_tables) > 0 ? Math.round(Number(venue.poker_tables)) : 10;
  const verticalDemoBase = resolveVerticalClubJaqkDemoPath(targetVertical, {
    orgName: cleanOrg,
  });
  const parsedVerticalDemo = new URL(verticalDemoBase, SITE_ORIGIN);
  if (venue?.slug) parsedVerticalDemo.searchParams.set('venue', String(venue.slug));
  if (venue?.id != null) parsedVerticalDemo.searchParams.set('venueId', String(venue.id));
  if (venue?.city) parsedVerticalDemo.searchParams.set('city', String(venue.city));
  if (venue?.state) parsedVerticalDemo.searchParams.set('state', String(venue.state));
  parsedVerticalDemo.searchParams.set('tables', String(tables));
  const demoUrl = parsedVerticalDemo.href;

  const roiParams = new URLSearchParams({ org: cleanOrg, tables: String(tables) });
  if (venue?.city) roiParams.set('city', String(venue.city));
  if (venue?.state) roiParams.set('state', String(venue.state));
  const roiUrl = `${SITE_ORIGIN}/club-commander/poker-room-roi-calculator?${roiParams.toString()}`;

  const isCharity = targetVertical === 'charities';
  const subject = isCharity
    ? `Free Live Tournament Clock & QR Table Check-In For ${cleanOrg}`
    : `Live Waitlist, Table Floor & Tournament Clock Sandbox For ${cleanOrg}`;
  const message = isCharity
    ? `Hi ${cleanOrg} team - we configured a zero-cost live charity poker tournament clock, sponsor showcase, and QR table check-in sandbox for your room: ${demoUrl} (ROI & fundraiser calculator: ${roiUrl}). Happy to unlock your verified organizer portal whenever helpful.`
    : `Hi ${cleanOrg} team - we configured an interactive Club Commander live waitlist, table floor, and tournament clock sandbox for ${cleanOrg}: ${demoUrl} (table-fee & waitlist ROI breakdown: ${roiUrl}). Happy to unlock your verified room listing whenever helpful.`;

  return {
    subject,
    message,
    demoUrl,
    roiUrl,
    contactPacketReadyAt: nowIso,
  };
}

export async function persistZeroEmailVenueContactPacket(
  supabase,
  { venue, targetVertical, normalizedVenueType, normalizedSite, contactPacket, nowIso }
) {
  if (!supabase || typeof supabase.from !== 'function' || !venue?.id || !contactPacket) {
    return false;
  }
  const rawFoundPhone = normalizePhoneE164(venue.phone || '') || null;
  const foundPhone =
    rawFoundPhone && !/^\+1555\d{7}$/.test(rawFoundPhone) ? rawFoundPhone : null;
  const socialObj =
    venue.social_links && typeof venue.social_links === 'object' && !Array.isArray(venue.social_links)
      ? venue.social_links
      : {};
  const contactFormUrl = venue.contact_form_url ? sanitizeHttpUrl(venue.contact_form_url, 500) : null;
  const facebookUrl = socialObj.facebook || null;
  const instagramUrl = socialObj.instagram || null;
  if (!contactFormUrl && !foundPhone && !facebookUrl && !instagramUrl) {
    return false;
  }

  const venueEnrichmentPatch = {
    ...(contactFormUrl ? { contact_form_url: contactFormUrl } : {}),
    ...(facebookUrl || instagramUrl
      ? {
          social_links: {
            ...socialObj,
            ...(facebookUrl ? { facebook: facebookUrl } : {}),
            ...(instagramUrl ? { instagram: instagramUrl } : {}),
          },
        }
      : {}),
  };
  if (Object.keys(venueEnrichmentPatch).length > 0) {
    await safeUpdateTableWithPhase14Fallback(
      supabase,
      'poker_venues',
      'id',
      venue.id,
      venueEnrichmentPatch
    );
  }

  // `growth_captured_leads` enforces `CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL)`.
  // When `!foundPhone`, persist contact_form_url / social_links cleanly on `poker_venues`
  // without attempting an invalid null-email + null-phone insert on `growth_captured_leads`.
  if (!foundPhone) {
    return { ok: true, persistedOnVenueOnly: true };
  }

  const dbVertical = toDbGrowthVertical(targetVertical);
  const contactKey = `phone:${foundPhone}`;
  const cleanOrg = sanitizeProspectOrganizationName(venue.name, '', normalizedSite).slice(0, 140);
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

  try {
    const { data: existingRows } = await supabase
      .from('growth_captured_leads')
      .select('id, tool_config')
      .eq('vertical', dbVertical)
      .eq('contact_key', contactKey)
      .limit(1);
    const existing = Array.isArray(existingRows) ? existingRows[0] || null : null;

    if (existing?.id) {
      const prevTc =
        existing.tool_config &&
        typeof existing.tool_config === 'object' &&
        !Array.isArray(existing.tool_config)
          ? existing.tool_config
          : {};
      await supabase
        .from('growth_captured_leads')
        .update({
          phone_e164: foundPhone,
          tool_config: {
            ...prevTc,
            autoScraped: true,
            contactPacket,
            ...(contactFormUrl ? { contactFormUrl } : {}),
            ...(facebookUrl ? { facebookUrl } : {}),
            ...(instagramUrl ? { instagramUrl } : {}),
            matchedVenueId: String(venue.id),
            matchedVenueName: cleanOrg,
          },
          updated_at: nowIso,
        })
        .eq('id', existing.id)
        .select('id');
      return true;
    }

    const tableCode = generateTableCode(dbVertical);
    const captureToken = randomBytes(24).toString('hex');
    const captureTokenHash = createHash('sha256').update(captureToken).digest('hex');
    const { data: inserted, error } = await supabase
      .from('growth_captured_leads')
      .insert({
        capture_token_hash: captureTokenHash,
        table_code: tableCode,
        vertical: dbVertical,
        role_type: toDbGrowthRoleType(roleByVertical[dbVertical] || 'club_manager', dbVertical),
        language: 'en',
        email: null,
        phone_e164: foundPhone,
        contact_key: contactKey,
        display_name: cleanOrg.slice(0, 120),
        organization_name: cleanOrg,
        city: venue.city || null,
        state: normalizeUsStateCode(venue.state),
        whale_score: Math.min(96, 80 + Math.min(14, Number(venue.poker_tables || 0))),
        triage_status: 'new',
        step_completed: 1,
        utm_source: 'autonomous_scraper',
        utm_medium: 'multichannel_contact_packet',
        utm_campaign: 'domain_search_rescue',
        tool_config: {
          autoScraped: true,
          autoSourceType: 'poker_venue_website',
          sourceUrl: normalizedSite || null,
          websiteUrl: normalizedSite || null,
          contactFormUrl,
          facebookUrl,
          instagramUrl,
          matchedVenueId: String(venue.id),
          matchedVenueName: cleanOrg,
          venueType: normalizedVenueType,
          contactPacket,
        },
        updated_at: nowIso,
      })
      .select('id')
      .maybeSingle();

    return !error && Boolean(inserted?.id);
  } catch {
    return false;
  }
}

function extractDomainSearchRssItems(rawXml) {
  const xml = String(rawXml || '');
  const items = [];
  const itemRe = /<item\b[\s\S]*?<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) !== null && items.length < 16) {
    const block = m[0];
    const rawTitle = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(block) || [])[1] || '';
    const rawDesc = (/<description[^>]*>([\s\S]*?)<\/description>/i.exec(block) || [])[1] || '';
    const rawLink = cleanXmlOrHtmlToPlainText(
      (/<link[^>]*>([\s\S]*?)<\/link>/i.exec(block) || [])[1] || ''
    );
    const title = decodeJsonEscapedText(decodeBasicHtmlEntities(cleanXmlOrHtmlToPlainText(rawTitle)));
    const description = decodeJsonEscapedText(
      decodeBasicHtmlEntities(cleanXmlOrHtmlToPlainText(rawDesc))
    );
    const link = unwrapSearchResultLink(rawLink);
    items.push({ title, description, link });
  }
  return items;
}

/**
 * PIPELINE 1B: Off-Site `"@<venuedomain.com>"` Email Discovery Waterfall
 * (`rescueNoEmailVenuesViaPublicDomainSearch`).
 * Queries Bing RSS (`2600ms` timeout) for active, unsuppressed, unclaimed `poker_venues`
 * whose direct website crawl yielded `email IS NULL` (`last_outreach_crawled_at IS NOT NULL`
 * and `domain_search_attempted_at IS NULL`), extracts attributable `@<domain>` (or subdomain)
 * addresses from RSS `<title>` / `<description>` snippets and up to 2 same-domain `<link>` URLs,
 * ranks role inboxes (`poker@`, `tournaments@`, `info@`), verifies DNS MX records, stamps
 * `domain_search_attempted_at` on `poker_venues`, and enqueues with `sourceType: 'domain_search_rescue'`.
 */
export async function rescueNoEmailVenuesViaPublicDomainSearch(
  supabase,
  {
    batchSize = 6,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || typeof fetchImpl !== 'function') {
    return {
      scanned: 0,
      attempted: 0,
      emailsExtracted: 0,
      rescuedCount: 0,
      queuedCount: 0,
      contactPacketsPreparedCount: 0,
      items: [],
    };
  }

  const safeLimit = Math.max(1, Math.min(15, Number(batchSize) || 6));
  let venueQueryRes;
  try {
    venueQueryRes = await supabase
      .from('poker_venues')
      .select(
        'id, name, slug, city, state, website, email, phone, social_links, contact_form_url, venue_type, poker_tables, is_active, commander_enabled, is_claimed, is_suppressed, last_outreach_crawled_at, domain_search_attempted_at, outreach_email_source, outreach_extractor_version'
      )
      .eq('is_active', true)
      .eq('is_claimed', false)
      .eq('commander_enabled', false)
      .eq('is_suppressed', false)
      .neq('venue_type', 'series')
      .neq('venue_type', 'tour')
      .not('website', 'is', null)
      .is('email', null)
      .not('last_outreach_crawled_at', 'is', null)
      .is('domain_search_attempted_at', null)
      .neq('id', 1996)
      .order('last_outreach_crawled_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(safeLimit);
  } catch {
    return {
      scanned: 0,
      attempted: 0,
      emailsExtracted: 0,
      rescuedCount: 0,
      queuedCount: 0,
      contactPacketsPreparedCount: 0,
      items: [],
    };
  }

  const { data: rows, error } = venueQueryRes || {};
  if (error || !Array.isArray(rows) || rows.length === 0) {
    return {
      scanned: 0,
      attempted: 0,
      emailsExtracted: 0,
      rescuedCount: 0,
      queuedCount: 0,
      contactPacketsPreparedCount: 0,
      items: [],
    };
  }

  const eligible = rows
    .filter(
      (v) =>
        v &&
        v.is_active !== false &&
        v.is_claimed !== true &&
        v.commander_enabled !== true &&
        v.is_suppressed !== true &&
        (!v.email || !String(v.email).trim()) &&
        Boolean(v.last_outreach_crawled_at) &&
        !v.domain_search_attempted_at &&
        typeof v.website === 'string' &&
        v.website.trim().length > 4 &&
        !/^zz\s+internal\s+qa/i.test(String(v.name || ''))
    )
    .slice(0, safeLimit);

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  let contactPacketsPreparedCount = 0;
  const items = [];

  for (let offset = 0; offset < eligible.length; offset += 5) {
    const chunk = eligible.slice(offset, offset + 5);
    const chunkOutcomes = await Promise.all(
      chunk.map(async (venue) => {
        let normalizedSite = String(venue.website || '').trim();
        if (!/^https?:\/\//i.test(normalizedSite)) {
          normalizedSite = `https://${normalizedSite}`;
        }

        const normalizedVenueType =
          String(venue.venue_type || 'poker_club').trim().toLowerCase() || 'poker_club';
        const targetVertical = normalizedVenueType === 'charity' ? 'charities' : 'poker_clubs';

        let venueHost = '';
        let venueDomain = '';
        try {
          const parsedSite = new URL(normalizedSite);
          venueHost = parsedSite.hostname.toLowerCase().replace(/^www\./, '');
          venueDomain = registrableDomainApprox(venueHost);
        } catch {
          venueHost = '';
          venueDomain = '';
        }

        const isInvalidCorporateDomain =
          !venueDomain ||
          !venueDomain.includes('.') ||
          !isSafePublicCrawlUrl(normalizedSite) ||
          isNewsOrAggregatorUrl(normalizedSite) ||
          hostMatchesDomainList(venueHost, NEWS_AND_AGGREGATOR_DOMAINS) ||
          hostMatchesDomainList(venueHost, DIRECTORY_AGGREGATOR_DOMAINS) ||
          hostMatchesDomainList(venueHost, PARKED_OR_OFF_TOPIC_HOSTS) ||
          hostMatchesDomainList(venueHost, BIO_LINK_HUB_DOMAINS) ||
          PERSONAL_MAILBOX_DOMAINS.has(venueDomain) ||
          BLOCKED_EMAIL_DOMAINS.has(venueDomain) ||
          isScraperDisqualifiedDomainOrOrg({
            domain: venueDomain,
            url: normalizedSite,
            organizationName: venue.name || '',
            vertical: targetVertical,
          });

        if (isInvalidCorporateDomain) {
          return {
            venue,
            normalizedSite,
            normalizedVenueType,
            targetVertical,
            skippedInvalidDomain: true,
            primaryEmail: null,
            alternateEmails: [],
            discoveredSourceUrl: null,
          };
        }

        const candidateMap = new Map();
        let discoveredSourceUrl = null;

        const matchesVenueDomain = (rawCandidate) => {
          const clean = decodeJsonEscapedText(String(rawCandidate || ''))
            .trim()
            .replace(/^mailto:/i, '')
            .split(/[?#]/)[0]
            .replace(/^[<('"[\s]+|[>)'"\],\s.;:]+$/g, '')
            .toLowerCase();
          if (!clean.includes('@')) return null;
          const emailDomain = clean.slice(clean.lastIndexOf('@') + 1);
          if (emailDomain !== venueDomain && !emailDomain.endsWith(`.${venueDomain}`)) {
            return null;
          }
          if (
            !isEligibleScrapedOutreachEmail(clean, {
              pageHost: venueDomain,
              sourceMethod: 'domain_search_rescue',
            })
          ) {
            return null;
          }
          if (
            !isAttributableOutreachEmail(clean, {
              websiteUrl: normalizedSite,
              organizationName: venue.name || '',
              sourceMethod: 'domain_search_rescue',
            })
          ) {
            return null;
          }
          return clean;
        };

        const addScoredCandidate = (rawCandidate, sourceMethod, sourceUrlHint) => {
          const validEmail = matchesVenueDomain(rawCandidate);
          if (!validEmail) return;
          const score = scoreCandidateEmail(validEmail, {
            pageHost: venueDomain,
            sourceMethod,
          });
          const prev = candidateMap.get(validEmail);
          if (!prev || score > prev.score) {
            candidateMap.set(validEmail, {
              email: validEmail,
              score,
              sourceMethod,
              sourceUrl: sourceUrlHint || normalizedSite,
            });
            if (!discoveredSourceUrl && sourceUrlHint) {
              discoveredSourceUrl = sourceUrlHint;
            }
          }
        };

        const runBingDomainPass = async (queryText) => {
          const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(
            queryText
          )}`;
          let xml = '';
          try {
            const resp = await fetchImpl(rssUrl, {
              method: 'GET',
              headers: {
                Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
                'User-Agent': CRAWLER_USER_AGENT,
              },
              signal: AbortSignal.timeout(2600),
            });
            if (!resp?.ok) return;
            xml = String((await resp.text()) || '');
          } catch {
            return;
          }
          if (!xml) return;

          const rssItems = extractDomainSearchRssItems(xml);
          const sameDomainUrls = [];

          for (const item of rssItems) {
            const snippetBlob = `${item.title} ${item.description}`.replace(
              /\b([a-z0-9._%+-]{1,48})\s*(?:\[at\]|\(at\))\s*([a-z0-9.-]{2,80})\s*(?:\[dot\]|\(dot\)|\.)\s*([a-z]{2,10})\b/gi,
              '$1@$2.$3'
            );
            const emailTokenRe =
              /\b([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{3,120}\.[a-zA-Z]{2,10})\b/g;
            let em;
            while ((em = emailTokenRe.exec(snippetBlob)) !== null) {
              addScoredCandidate(em[1], 'domain_search_rescue', item.link || normalizedSite);
            }

            if (item.link && sameDomainUrls.length < 2 && isSafePublicCrawlUrl(item.link)) {
              try {
                const linkParsed = new URL(item.link);
                const linkHost = linkParsed.hostname.toLowerCase().replace(/^www\./, '');
                if (
                  (linkHost === venueDomain || linkHost.endsWith(`.${venueDomain}`)) &&
                  !sameDomainUrls.includes(linkParsed.href)
                ) {
                  sameDomainUrls.push(linkParsed.href);
                }
              } catch {
                /* ignore malformed RSS link */
              }
            }
          }

          for (const sameUrl of sameDomainUrls.slice(0, 2)) {
            let pathname = '';
            try {
              pathname = new URL(sameUrl).pathname;
            } catch {
              pathname = '';
            }
            if (TOURNAMENT_PDF_LINK_RE.test(pathname)) {
              const pdfEmails = await extractAttributableEmailsFromPdfUrl(sameUrl, {
                websiteUrl: normalizedSite,
                organizationName: venue.name || '',
                fetchImpl,
                timeoutMs: 2600,
              });
              for (const pe of pdfEmails) {
                addScoredCandidate(pe, 'pdf_structure', sameUrl);
              }
              continue;
            }
            const page = await fetchPublicOrgWebsiteSafe(sameUrl, {
              fetchImpl,
              timeoutMs: 2600,
            });
            if (!page.ok || !page.html) continue;
            const extracted = extractContactsFromOrgHtml(
              page.html,
              page.finalUrl || sameUrl,
              { organizationName: venue.name || '' }
            );
            for (const cand of extracted.scoredCandidates || []) {
              addScoredCandidate(
                cand.email,
                cand.sourceMethod || 'domain_search_rescue',
                page.finalUrl || sameUrl
              );
            }
          }
        };

        const primaryQuery = `"@${venueDomain}" poker OR contact OR info`;
        await runBingDomainPass(primaryQuery);

        if (candidateMap.size === 0 && String(venue.name || '').trim().length >= 2) {
          const fallbackQuery = `"${String(venue.name || '').trim()}" "@${venueDomain}"`;
          await runBingDomainPass(fallbackQuery);
        }

        const mxValidCandidates = await filterEmailsByMxValidity([...candidateMap.values()], {
          dnsResolver,
          fetchImpl,
          adm: supabase,
        });

        const primaryCandidate = mxValidCandidates[0] || null;
        return {
          venue,
          normalizedSite,
          normalizedVenueType,
          targetVertical,
          skippedInvalidDomain: false,
          primaryEmail: primaryCandidate?.email || null,
          alternateEmails: mxValidCandidates.slice(1, 5).map((c) => c.email),
          discoveredSourceUrl: primaryCandidate?.sourceUrl || discoveredSourceUrl || normalizedSite,
        };
      })
    );

    for (const outcome of chunkOutcomes) {
      const {
        venue,
        normalizedSite,
        normalizedVenueType,
        targetVertical,
        skippedInvalidDomain,
        primaryEmail,
        alternateEmails,
        discoveredSourceUrl,
      } = outcome;

      if (!skippedInvalidDomain) {
        scanned += 1;
      }

      if (!dryRun) {
        const venuePatch = {
          domain_search_attempted_at: nowIso,
          ...(primaryEmail
            ? {
                email: primaryEmail,
                outreach_email_source: 'domain_search_rescue',
                outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION,
              }
            : {}),
        };
        await safeUpdateTableWithPhase14Fallback(
          supabase,
          'poker_venues',
          'id',
          venue.id,
          venuePatch
        );
      }

      if (!primaryEmail) {
        const socialObj =
          venue.social_links &&
          typeof venue.social_links === 'object' &&
          !Array.isArray(venue.social_links)
            ? venue.social_links
            : {};
        const hasFallbackChannel = Boolean(
          venue.contact_form_url ||
            normalizePhoneE164(venue.phone || '') ||
            socialObj.facebook ||
            socialObj.instagram
        );
        if (hasFallbackChannel && !skippedInvalidDomain) {
          const contactPacket = buildZeroEmailVenueContactPacket(venue, {
            targetVertical,
            normalizedSite,
            nowIso,
          });
          if (dryRun) {
            contactPacketsPreparedCount += 1;
            items.push({
              venueId: venue.id,
              name: venue.name,
              email: null,
              vertical: targetVertical,
              venueType: normalizedVenueType,
              website: normalizedSite,
              contactPacket,
              dryRun: true,
            });
          } else {
            const savedPacket = await persistZeroEmailVenueContactPacket(supabase, {
              venue,
              targetVertical,
              normalizedVenueType,
              normalizedSite,
              contactPacket,
              nowIso,
            });
            if (savedPacket) {
              contactPacketsPreparedCount += 1;
            }
          }
        }
        continue;
      }
      emailsExtracted += 1;

      if (dryRun) {
        items.push({
          venueId: venue.id,
          name: venue.name,
          email: primaryEmail,
          alternateEmails,
          vertical: targetVertical,
          venueType: normalizedVenueType,
          sourceType: 'domain_search_rescue',
          website: normalizedSite,
          dryRun: true,
        });
        continue;
      }

      const existingSocialLinksObj =
        venue.social_links &&
        typeof venue.social_links === 'object' &&
        !Array.isArray(venue.social_links)
          ? venue.social_links
          : null;

      const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
        email: primaryEmail,
        alternateEmails,
        mxVerified: true,
        socialLinks:
          existingSocialLinksObj && Object.keys(existingSocialLinksObj).length > 0
            ? existingSocialLinksObj
            : null,
        contactFormUrl: venue.contact_form_url || null,
        phoneE164: normalizePhoneE164(venue.phone || '') || null,
        prospectName: `${venue.name} Poker Room`,
        organizationName: venue.name,
        vertical: targetVertical,
        sourceType: 'domain_search_rescue',
        sourceUrl: discoveredSourceUrl || normalizedSite,
        websiteUrl: normalizedSite,
        venueId: venue.id,
        venueSlug: venue.slug || null,
        city: venue.city || null,
        state: venue.state || null,
        whaleScore: Math.min(96, 82 + Math.min(14, Number(venue.poker_tables || 0))),
        extraMetadata: {
          venueType: normalizedVenueType,
          pokerTables: Number(venue.poker_tables || 0) || null,
          extractionMethod: 'domain_search_rescue',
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
    attempted: scanned,
    emailsExtracted,
    rescuedCount: emailsExtracted,
    queuedCount,
    contactPacketsPreparedCount,
    items,
  };
}

/**
 * PIPELINE 1C: Autonomous Bounce-to-Domain & Social Rescue (`rescueBouncedOutreachViaDomainAndSocial`).
 * Queries `growth_auto_outreach_queue` where `outreach_status = 'bounced'` and
 * `fallback_attempted = false` (`limit(batchSize)`), runs off-site `"@<recipient_domain>"`
 * public search + public Facebook page email rescue (if linked `poker_venues.social_links.facebook`
 * exists), excludes the bounced `prospect_email`, verifies DNS `MX`, and rotates the queue row
 * back to `outreach_status = 'queued'` with `fallback_attempted = true` and
 * `metadata.subSource = 'bounce_domain_rescue'` (or stamps `fallback_attempted = true` when exhausted).
 */
export async function rescueBouncedOutreachViaDomainAndSocial(
  supabase,
  {
    batchSize = 3,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || typeof fetchImpl !== 'function') {
    return {
      scanned: 0,
      attempted: 0,
      rescuedCount: 0,
      queuedCount: 0,
      exhaustedCount: 0,
      items: [],
    };
  }

  const safeBatch = Math.max(1, Math.min(15, Number(batchSize) || 3));
  let queueRes;
  try {
    queueRes = await supabase
      .from('growth_auto_outreach_queue')
      .select(
        'id, dedupe_key, prospect_email, recipient_domain, organization_name, vertical, source_type, website_url, source_url, venue_id, alternate_emails, outreach_status, fallback_attempted, metadata'
      )
      .eq('outreach_status', 'bounced')
      .eq('fallback_attempted', false)
      .limit(safeBatch);
    if (queueRes?.error) {
      queueRes = await supabase
        .from('growth_auto_outreach_queue')
        .select('*')
        .eq('outreach_status', 'bounced')
        .eq('fallback_attempted', false)
        .limit(safeBatch);
    }
  } catch {
    return {
      scanned: 0,
      attempted: 0,
      rescuedCount: 0,
      queuedCount: 0,
      exhaustedCount: 0,
      items: [],
    };
  }

  const rawRows = !queueRes?.error && Array.isArray(queueRes?.data) ? queueRes.data : [];
  const bouncedRows = rawRows
    .filter(
      (r) =>
        r &&
        r.id != null &&
        String(r.outreach_status || '').toLowerCase() === 'bounced' &&
        r.fallback_attempted !== true
    )
    .slice(0, safeBatch);

  if (bouncedRows.length === 0) {
    return {
      scanned: 0,
      attempted: 0,
      rescuedCount: 0,
      queuedCount: 0,
      exhaustedCount: 0,
      items: [],
    };
  }

  const linkedVenueById = new Map();
  const bounceVenueIds = [
    ...new Set(
      bouncedRows
        .map((r) => Number(r.venue_id))
        .filter((id) => Number.isFinite(id) && id > 0)
    ),
  ].slice(0, 15);

  if (bounceVenueIds.length > 0) {
    try {
      // in-list: bounded max 15 bounced queue venue IDs
      const { data: vRows } = await supabase
        .from('poker_venues')
        .select('id, name, website, social_links, email')
        .in('id', bounceVenueIds.slice(0, 15));
      if (Array.isArray(vRows)) {
        for (const vr of vRows) {
          if (vr?.id != null) linkedVenueById.set(Number(vr.id), vr);
        }
      }
    } catch {
      /* graceful fallback when mock lacks poker_venues */
    }
  }

  let scanned = 0;
  let rescuedCount = 0;
  let queuedCount = 0;
  let exhaustedCount = 0;
  const items = [];

  for (const row of bouncedRows) {
    scanned += 1;
    const oldEmail = String(row.prospect_email || '')
      .trim()
      .toLowerCase();
    const existingMeta =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? row.metadata
        : {};
    const excludedEmails = new Set(
      [oldEmail, String(existingMeta.previousBouncedEmail || '').trim().toLowerCase()].filter(
        Boolean
      )
    );

    const linkedVenue =
      row.venue_id != null ? linkedVenueById.get(Number(row.venue_id)) || null : null;
    const effectiveSiteUrl =
      normalizeNonBlockedCrawlCandidateUrl(
        row.website_url || linkedVenue?.website || row.source_url || ''
      ) || '';

    let corporateDomain = String(row.recipient_domain || '')
      .trim()
      .toLowerCase();
    if (!corporateDomain && oldEmail.includes('@')) {
      corporateDomain = oldEmail.slice(oldEmail.lastIndexOf('@') + 1);
    }
    if (
      (!corporateDomain || PERSONAL_MAILBOX_DOMAINS.has(corporateDomain)) &&
      effectiveSiteUrl
    ) {
      try {
        corporateDomain = registrableDomainApprox(new URL(effectiveSiteUrl).hostname);
      } catch {
        /* keep existing */
      }
    }

    const orgLabel = sanitizeProspectOrganizationName(
      row.organization_name,
      linkedVenue?.name || '',
      effectiveSiteUrl || (corporateDomain ? `https://${corporateDomain}` : '')
    );

    const isInvalidDomain =
      !corporateDomain ||
      !corporateDomain.includes('.') ||
      PERSONAL_MAILBOX_DOMAINS.has(corporateDomain) ||
      BLOCKED_EMAIL_DOMAINS.has(corporateDomain) ||
      isScraperDisqualifiedDomainOrOrg({
        domain: corporateDomain,
        url: effectiveSiteUrl || `https://${corporateDomain}`,
        organizationName: orgLabel,
        vertical: row.vertical || 'poker_clubs',
      });

    const attributionSiteUrl =
      effectiveSiteUrl || (corporateDomain ? `https://${corporateDomain}` : '');
    const candidateMap = new Map();

    const considerRescuedEmail = (rawCand, sourceMethod) => {
      const clean = decodeJsonEscapedText(String(rawCand || ''))
        .trim()
        .replace(/^mailto:/i, '')
        .split(/[?#]/)[0]
        .replace(/^[<('"[\s]+|[>)'"\],\s.;:]+$/g, '')
        .toLowerCase();
      if (!clean || !clean.includes('@') || excludedEmails.has(clean)) return;
      const candDomain = clean.slice(clean.lastIndexOf('@') + 1);
      if (
        corporateDomain &&
        !PERSONAL_MAILBOX_DOMAINS.has(corporateDomain) &&
        candDomain !== corporateDomain &&
        !candDomain.endsWith(`.${corporateDomain}`)
      ) {
        return;
      }
      if (
        !isEligibleScrapedOutreachEmail(clean, {
          pageHost: corporateDomain || '',
          sourceMethod,
        })
      ) {
        return;
      }
      if (
        attributionSiteUrl &&
        !isAttributableOutreachEmail(clean, {
          websiteUrl: attributionSiteUrl,
          organizationName: orgLabel,
          sourceMethod,
        })
      ) {
        return;
      }
      const score = scoreCandidateEmail(clean, {
        pageHost: corporateDomain || '',
        sourceMethod,
      });
      const prev = candidateMap.get(clean);
      if (!prev || score > prev.score) {
        candidateMap.set(clean, { email: clean, score, sourceMethod });
      }
    };

    if (!isInvalidDomain) {
      if (Array.isArray(row.alternate_emails)) {
        for (const alt of row.alternate_emails) {
          considerRescuedEmail(alt, 'domain_search_rescue');
        }
      }

      // 1. Off-site "@<recipient_domain>" public search rescue
      const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(
        `"@${corporateDomain}" poker OR contact OR info`
      )}`;
      try {
        const resp = await fetchImpl(rssUrl, {
          method: 'GET',
          headers: {
            Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
            'User-Agent': CRAWLER_USER_AGENT,
          },
          signal: AbortSignal.timeout(2600),
        });
        if (resp?.ok) {
          const xml = String((await resp.text()) || '');
          const rssItems = extractDomainSearchRssItems(xml);
          const sameDomainLinks = [];
          for (const item of rssItems) {
            const snippet = `${item.title} ${item.description}`.replace(
              /\b([a-z0-9._%+-]{1,48})\s*(?:\[at\]|\(at\))\s*([a-z0-9.-]{2,80})\s*(?:\[dot\]|\(dot\)|\.)\s*([a-z]{2,10})\b/gi,
              '$1@$2.$3'
            );
            const tokenRe =
              /\b([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{3,120}\.[a-zA-Z]{2,10})\b/g;
            let em;
            while ((em = tokenRe.exec(snippet)) !== null) {
              considerRescuedEmail(em[1], 'domain_search_rescue');
            }
            if (item.link && sameDomainLinks.length < 1 && isSafePublicCrawlUrl(item.link)) {
              try {
                const lh = new URL(item.link).hostname.toLowerCase().replace(/^www\./, '');
                if (lh === corporateDomain || lh.endsWith(`.${corporateDomain}`)) {
                  sameDomainLinks.push(item.link);
                }
              } catch {
                /* ignore */
              }
            }
          }
          for (const sameUrl of sameDomainLinks) {
            const page = await fetchPublicOrgWebsiteSafe(sameUrl, {
              fetchImpl,
              timeoutMs: 2400,
            });
            if (page.ok && page.html) {
              const ext = extractContactsFromOrgHtml(page.html, page.finalUrl || sameUrl, {
                organizationName: orgLabel,
              });
              for (const cand of ext.scoredCandidates || []) {
                considerRescuedEmail(cand.email, cand.sourceMethod || 'domain_search_rescue');
              }
            }
          }
        }
      } catch {
        /* non-fatal Bing search */
      }

      // 2. Public Facebook page email rescue if linked social_links.facebook exists
      const venueSocial =
        linkedVenue?.social_links &&
        typeof linkedVenue.social_links === 'object' &&
        !Array.isArray(linkedVenue.social_links)
          ? linkedVenue.social_links
          : {};
      const fbUrl =
        venueSocial.facebook ||
        existingMeta?.socialLinks?.facebook ||
        existingMeta?.facebookUrl ||
        null;
      if (fbUrl && attributionSiteUrl) {
        const fbRes = await rescueVenueContactFromPublicFacebookPage(fbUrl, {
          venueWebsiteUrl: attributionSiteUrl,
          venueName: orgLabel,
          fetchImpl,
          timeoutMs: 2600,
        });
        for (const fbEmail of fbRes.emails || []) {
          considerRescuedEmail(fbEmail, 'facebook_page_rescue');
        }
      }
    }

    const mxValid = await filterEmailsByMxValidity([...candidateMap.values()], {
      dnsResolver,
      fetchImpl,
      adm: supabase,
    });

    let rescuedEmail = null;
    for (const cand of mxValid) {
      if (excludedEmails.has(cand.email)) continue;
      // Ensure the rescued address isn't suppressed or already queued on another row
      let blocked = false;
      try {
        const [supCheck, dupCheck] = await Promise.all([
          Promise.resolve(
            supabase
              .from('growth_suppressions')
              .select('id')
              .eq('suppression_type', 'email')
              .eq('normalized_value', cand.email)
              .limit(1)
          ).catch(() => ({ data: [], error: null })),
          Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .select('id')
              .eq('dedupe_key', `email:${cand.email}`)
              .neq('id', row.id)
              .limit(1)
          ).catch(() => ({ data: [], error: null })),
        ]);
        if (
          (Array.isArray(supCheck?.data) && supCheck.data.length > 0) ||
          (Array.isArray(dupCheck?.data) && dupCheck.data.length > 0)
        ) {
          blocked = true;
        }
      } catch {
        blocked = false;
      }
      if (!blocked) {
        rescuedEmail = cand.email;
        break;
      }
    }

    if (rescuedEmail) {
      const remainingAlternates = mxValid
        .map((c) => c.email)
        .filter((e) => e !== rescuedEmail && !excludedEmails.has(e))
        .slice(0, 4);
      const nextMeta = {
        ...existingMeta,
        subSource: 'bounce_domain_rescue',
        previousBouncedEmail: oldEmail,
      };
      const normalizedSourceType = normalizeAutoOutreachSourceType(
        row.source_type || 'bounce_domain_rescue'
      );

      if (!dryRun) {
        const { error: updErr } = await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              prospect_email: rescuedEmail,
              dedupe_key: `email:${rescuedEmail}`,
              recipient_domain: rescuedEmail.split('@')[1] || corporateDomain,
              source_type: normalizedSourceType,
              outreach_status: 'queued',
              touch_count: 0,
              fallback_attempted: true,
              mx_verified_at: nowIso,
              last_error: null,
              ...(remainingAlternates.length > 0
                ? { alternate_emails: remainingAlternates }
                : {}),
              metadata: nextMeta,
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .select('id')
        ).catch((e) => ({ error: e }));

        if (updErr) {
          await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update({ fallback_attempted: true, updated_at: nowIso })
              .eq('id', row.id)
              .select('id')
          ).catch(() => null);
          exhaustedCount += 1;
          continue;
        }

        if (linkedVenue?.id != null && (!linkedVenue.email || linkedVenue.email === oldEmail)) {
          await safeUpdateTableWithPhase14Fallback(supabase, 'poker_venues', 'id', linkedVenue.id, {
            email: rescuedEmail,
            outreach_email_source: 'domain_search_rescue',
            outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION,
          });
        }
      }

      rescuedCount += 1;
      queuedCount += 1;
      items.push({
        queueId: row.id,
        previousBouncedEmail: oldEmail,
        email: rescuedEmail,
        organizationName: orgLabel,
        sourceType: normalizedSourceType,
        subSource: 'bounce_domain_rescue',
        dryRun: Boolean(dryRun),
      });
    } else {
      exhaustedCount += 1;
      if (!dryRun) {
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({ fallback_attempted: true, updated_at: nowIso })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
      }
    }
  }

  return {
    scanned,
    attempted: scanned,
    rescuedCount,
    queuedCount,
    exhaustedCount,
    items,
  };
}

function normalizeTourLookupKey(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

async function loadTourRegistryIndexSafe(supabase) {
  const byCode = new Map();
  const byName = new Map();
  if (!supabase || typeof supabase.from !== 'function') {
    return { byCode, byName };
  }
  try {
    let res = await supabase
      .from('tour_source_registry')
      .select(
        'id, tour_code, tour_name, official_website, schedule_url, alternate_urls, scrape_status, is_active'
      )
      .eq('is_active', true)
      .limit(120);
    if (res?.error) {
      res = await supabase
        .from('tour_source_registry')
        .select('id, tour_code, tour_name, official_website, schedule_url, alternate_urls, is_active')
        .eq('is_active', true)
        .limit(120);
    }
    if (Array.isArray(res?.data)) {
      for (const row of res.data) {
        if (!row) continue;
        if (String(row.scrape_status || '').trim().toLowerCase() === 'defunct') continue;
        const codeKey = normalizeTourLookupKey(row.tour_code);
        const nameKey = normalizeTourLookupKey(row.tour_name);
        if (codeKey) byCode.set(codeKey, row);
        if (nameKey) byName.set(nameKey, row);
      }
    }
  } catch {
    /* graceful fallback when mock DB lacks tour_source_registry */
  }
  return { byCode, byName };
}

function collectTourRegistryCandidateUrls(tourRow) {
  if (!tourRow) return [];
  const out = [];
  const candidates = [
    tourRow.official_website,
    tourRow.schedule_url,
    ...(Array.isArray(tourRow.alternate_urls) ? tourRow.alternate_urls : []),
  ];
  for (const raw of candidates) {
    const valid = normalizeNonBlockedCrawlCandidateUrl(raw);
    if (!valid) continue;
    if (isScraperDisqualifiedDomainOrOrg({ url: valid })) continue;
    if (!out.includes(valid)) {
      out.push(valid);
    }
    try {
      const origin = new URL(valid).origin;
      if (!out.includes(origin)) {
        out.push(origin);
      }
    } catch {
      /* ignore */
    }
    if (out.length >= 4) break;
  }
  return out;
}

function computeDaysAheadFromYmd(targetDateStr, todayYmd) {
  const raw = String(targetDateStr || '').trim().slice(0, 10);
  const mTarget = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const mToday = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(todayYmd || '').trim());
  if (!mTarget || !mToday) return null;
  const targetUtc = Date.UTC(Number(mTarget[1]), Number(mTarget[2]) - 1, Number(mTarget[3]));
  const todayUtc = Date.UTC(Number(mToday[1]), Number(mToday[2]) - 1, Number(mToday[3]));
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

function isTopTdOrPokerRoleEmail(email) {
  const local = String(email || '').split('@')[0]?.toLowerCase() || '';
  return ['td', 'tournaments', 'tournament', 'poker', 'pokerroom', 'cardroom'].some((prefix) =>
    matchesLocalPrefix(local, prefix)
  );
}

/**
 * PIPELINE 2: `public.poker_series` Autonomous Contact Crawler (`#1`, `#2`, `#18`).
 * Strict future-only (`end_date >= todayYmd`), `14-75` day pre-series buying-window
 * priority sort, direct `.pdf` TD extraction (`structure_pdf_url` & `schedule_pdf_url`),
 * sanitized series organization names (`sanitizeProspectOrganizationName`), and
 * unclaimed `hostVenue.email` fallback.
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
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, pdfEmailsExtractedCount: 0, items: [] };
  }

  const safeBatch = Math.max(1, Math.min(20, Number(batchSize) || 5));
  const fetchPoolLimit = Math.max(30, safeBatch * 6);
  const parsedNowMs = Date.parse(nowIso);
  const refDate = Number.isFinite(parsedNowMs) ? new Date(parsedNowMs) : new Date();
  const todayYmd = refDate.toISOString().slice(0, 10);
  const cutoffDateYmd = todayYmd;

  const buildSeriesQuery = (cols) => {
    let q = supabase.from('poker_series').select(cols);
    if (typeof q?.eq === 'function') q = q.eq('is_suppressed', false);
    if (typeof q?.gte === 'function') q = q.gte('end_date', cutoffDateYmd);
    if (typeof q?.order === 'function') {
      q = q
        .order('last_outreach_crawled_at', { ascending: true, nullsFirst: true })
        .order('start_date', { ascending: true });
    }
    return typeof q?.limit === 'function' ? q.limit(fetchPoolLimit) : q;
  };

  let seriesResult = await buildSeriesQuery(
    'id, series_uid, series_name, tour, tour_code, venue_id, venue_name, city, state, start_date, end_date, website, scrape_url, source_url, structure_pdf_url, schedule_pdf_url, is_suppressed, contact_email, last_outreach_crawled_at, outreach_extractor_version'
  );

  if (seriesResult?.error) {
    seriesResult = await buildSeriesQuery(
      'id, series_uid, series_name, tour, tour_code, venue_id, venue_name, city, state, start_date, end_date, website, source_url, structure_pdf_url, schedule_pdf_url, is_suppressed, contact_email, last_outreach_crawled_at, outreach_extractor_version'
    );
  }

  if (seriesResult?.error) {
    seriesResult = await buildSeriesQuery(
      'id, series_uid, series_name, tour, venue_name, venue_id, city, state, start_date, end_date, website, source_url, is_suppressed, last_outreach_crawled_at, contact_email'
    );
  }

  if (seriesResult?.error) {
    seriesResult = await buildSeriesQuery('*');
  }

  const { data: rows, error } = seriesResult || {};
  if (error || !Array.isArray(rows) || rows.length === 0) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, pdfEmailsExtractedCount: 0, items: [] };
  }

  const eligiblePool = [];
  const skippedUncrawledIds = [];

  for (const s of rows) {
    if (!s || s.id == null) continue;
    if (s.is_suppressed === true) {
      if (!s.last_outreach_crawled_at) skippedUncrawledIds.push(s.id);
      continue;
    }

    // Strict future-only guard: never crawl series whose end_date < todayYmd (or start_date < todayYmd when end_date is missing)
    const endYmd = s.end_date ? String(s.end_date).trim().slice(0, 10) : '';
    const startYmd = s.start_date ? String(s.start_date).trim().slice(0, 10) : '';
    const isPastSeries = endYmd ? endYmd < todayYmd : Boolean(startYmd && startYmd < todayYmd);
    if (isPastSeries) {
      if (!s.last_outreach_crawled_at) skippedUncrawledIds.push(s.id);
      continue;
    }

    const seriesLabel = String(s.series_name || s.venue_name || '').trim();
    if (
      seriesLabel &&
      isScraperDisqualifiedDomainOrOrg({
        organizationName: seriesLabel,
        vertical: 'poker_clubs',
      })
    ) {
      if (!s.last_outreach_crawled_at) skippedUncrawledIds.push(s.id);
      continue;
    }
    const prevVersion = Number(s.outreach_extractor_version || 0);
    const hasContact = typeof s.contact_email === 'string' && s.contact_email.trim().length > 4;
    if (
      s.last_outreach_crawled_at &&
      (hasContact || prevVersion >= CURRENT_OUTREACH_EXTRACTOR_VERSION)
    ) {
      continue;
    }

    const daysAhead = computeDaysAheadFromYmd(s.start_date || s.end_date, todayYmd);
    const in14To75Window = daysAhead !== null && daysAhead >= 14 && daysAhead <= 75 ? 1 : 0;
    const baseWindowTier = scorePreEventBuyingWindowPriority(s.start_date, refDate);
    const buyingWindowTier = in14To75Window ? Math.max(3, baseWindowTier) : baseWindowTier;

    eligiblePool.push({
      series: s,
      in14To75Window,
      buyingWindowTier,
    });
  }

  eligiblePool.sort((a, b) => {
    if (b.in14To75Window !== a.in14To75Window) {
      return b.in14To75Window - a.in14To75Window;
    }
    if (b.buyingWindowTier !== a.buyingWindowTier) {
      return b.buyingWindowTier - a.buyingWindowTier;
    }
    const aCrawled = a.series.last_outreach_crawled_at ? 1 : 0;
    const bCrawled = b.series.last_outreach_crawled_at ? 1 : 0;
    if (aCrawled !== bCrawled) return aCrawled - bCrawled;
    const aStart = String(a.series.start_date || '9999-12-31');
    const bStart = String(b.series.start_date || '9999-12-31');
    if (aStart !== bStart) return aStart < bStart ? -1 : 1;
    return (Number(a.series.id) || 0) - (Number(b.series.id) || 0);
  });

  const selectedEntries = eligiblePool.slice(0, safeBatch);
  const candidateSeries = selectedEntries.map((entry) => entry.series);
  const buyingWindowTierById = new Map(
    selectedEntries.map((entry) => [entry.series.id, entry.buyingWindowTier])
  );

  if (!dryRun && skippedUncrawledIds.length > 0) {
    // in-list: bounded skipped series IDs capped at 25 so NULLS FIRST cursor never stalls
    await Promise.resolve(
      supabase
        .from('poker_series')
        .update({
          last_outreach_crawled_at: nowIso,
          outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION,
        })
        .in('id', skippedUncrawledIds.slice(0, 25))
        .select('id')
    ).catch(async () => {
      // in-list: bounded fallback skipped series IDs capped at 25
      await Promise.resolve(
        supabase
          .from('poker_series')
          .update({ last_outreach_crawled_at: nowIso })
          .in('id', skippedUncrawledIds.slice(0, 25))
          .select('id')
      ).catch(() => null);
    });
  }

  if (candidateSeries.length === 0) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, pdfEmailsExtractedCount: 0, items: [] };
  }

  // Batch-load `tour_source_registry` and host `poker_venues` once for the batch
  const tourIndex = await loadTourRegistryIndexSafe(supabase);
  const hostVenueById = new Map();
  const seriesVenueIds = [
    ...new Set(
      candidateSeries
        .map((s) => Number(s.venue_id))
        .filter((id) => Number.isFinite(id) && id > 0)
    ),
  ].slice(0, 25);

  if (seriesVenueIds.length > 0) {
    try {
      let hvRes = await supabase
        .from('poker_venues')
        .select('id, name, website, email, is_claimed, commander_enabled, city, state')
        .in('id', seriesVenueIds.slice(0, 25));
      if (hvRes?.error) {
        hvRes = await supabase
          .from('poker_venues')
          .select('id, name, website, city, state')
          .in('id', seriesVenueIds.slice(0, 25));
      }
      const hostVenues = hvRes?.data;
      if (Array.isArray(hostVenues)) {
        for (const hv of hostVenues) {
          if (hv?.id != null) hostVenueById.set(Number(hv.id), hv);
        }
      }
    } catch {
      /* graceful fallback */
    }
  }

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  let pdfEmailsExtractedCount = 0;
  const items = [];

  const crawledBatch = await Promise.all(
    candidateSeries.map(async (series) => {
      const hostVenue =
        series.venue_id != null ? hostVenueById.get(Number(series.venue_id)) || null : null;
      const fallbackVenueLabel = String(series.venue_name || hostVenue?.name || '').trim();
      const initialSiteHint =
        normalizeNonBlockedCrawlCandidateUrl(series.website) ||
        normalizeNonBlockedCrawlCandidateUrl(series.scrape_url) ||
        normalizeNonBlockedCrawlCandidateUrl(hostVenue?.website) ||
        normalizeNonBlockedCrawlCandidateUrl(series.source_url) ||
        '';
      let orgName = sanitizeProspectOrganizationName(
        series.series_name,
        fallbackVenueLabel,
        initialSiteHint
      )
        .trim()
        .slice(0, 140);
      // The room that hosts the series is the business, so the row carries its name.
      if (hostVenue?.name) orgName = String(hostVenue.name).trim().slice(0, 140);

      // Collect direct .pdf links from structure_pdf_url, schedule_pdf_url, and any .pdf website/scrape_url
      const seriesPdfUrls = [];
      const addPdfCandidate = (rawU) => {
        const cleanU = normalizeNonBlockedCrawlCandidateUrl(rawU);
        if (!cleanU) return;
        if (
          isScraperDisqualifiedDomainOrOrg({
            url: cleanU,
            organizationName: orgName,
            vertical: 'poker_clubs',
          })
        ) {
          return;
        }
        if (!seriesPdfUrls.includes(cleanU)) {
          seriesPdfUrls.push(cleanU);
        }
      };
      addPdfCandidate(series.structure_pdf_url);
      addPdfCandidate(series.schedule_pdf_url);

      // Resolve non-blocked HTML target URLs in priority order: (a) -> (b) -> (c) -> (d)
      const targetUrls = [];
      let resolutionSource = null;

      const pushHtmlOrPdfUrl = (rawU, sourceLabel) => {
        const cleanU = normalizeNonBlockedCrawlCandidateUrl(rawU);
        if (!cleanU) return;
        if (
          isScraperDisqualifiedDomainOrOrg({
            url: cleanU,
            organizationName: orgName,
            vertical: 'poker_clubs',
          })
        ) {
          return;
        }
        let pathname = '';
        try {
          pathname = new URL(cleanU).pathname;
        } catch {
          pathname = '';
        }
        if (TOURNAMENT_PDF_LINK_RE.test(pathname)) {
          if (!seriesPdfUrls.includes(cleanU)) seriesPdfUrls.push(cleanU);
          try {
            const origin = new URL(cleanU).origin;
            if (!targetUrls.includes(origin)) {
              targetUrls.push(origin);
              if (!resolutionSource) resolutionSource = sourceLabel;
            }
          } catch {
            /* ignore */
          }
          return;
        }
        if (!targetUrls.includes(cleanU)) {
          targetUrls.push(cleanU);
          if (!resolutionSource) resolutionSource = sourceLabel;
        }
      };

      // (a) series.website and series.scrape_url (official non-blocked domains)
      pushHtmlOrPdfUrl(series.website, 'series_website');
      pushHtmlOrPdfUrl(series.scrape_url, 'series_scrape_url');

      // (b) tour_source_registry match on tour_code or normalized tour name
      if (targetUrls.length === 0) {
        const codeKey = normalizeTourLookupKey(series.tour_code || series.tour);
        const nameKey = normalizeTourLookupKey(series.tour);
        const matchedTour =
          (codeKey && (tourIndex.byCode.get(codeKey) || tourIndex.byName.get(codeKey))) ||
          (nameKey && (tourIndex.byName.get(nameKey) || tourIndex.byCode.get(nameKey))) ||
          null;
        const tourUrls = collectTourRegistryCandidateUrls(matchedTour).filter(
          (u) =>
            !isScraperDisqualifiedDomainOrOrg({
              url: u,
              organizationName: orgName,
              vertical: 'poker_clubs',
            })
        );
        if (tourUrls.length > 0) {
          targetUrls.push(...tourUrls);
          resolutionSource = 'tour_source_registry';
        }
      }

      // (c) host poker_venues match on venue_id -> venue.website (plus non-blocked source_url if official)
      if (targetUrls.length === 0 && hostVenue) {
        pushHtmlOrPdfUrl(hostVenue.website, 'host_venue_website');
      }
      if (targetUrls.length === 0) {
        pushHtmlOrPdfUrl(series.source_url, 'series_source_url');
      }

      // If PDF flyer URLs exist on an official domain while HTML targetUrls is still empty, anchor on PDF origin
      if (targetUrls.length === 0 && seriesPdfUrls.length > 0) {
        try {
          targetUrls.push(new URL(seriesPdfUrls[0]).origin);
          resolutionSource = 'series_pdf_flyer';
        } catch {
          /* ignore */
        }
      }

      // (d) Bing RSS official-website search for `"${series_name} ${venue_name || ''} poker"`
      if (targetUrls.length === 0 && seriesPdfUrls.length === 0 && (series.series_name || series.venue_name)) {
        const bingSeriesQuery = `"${String(orgName || series.series_name || '').trim()}" ${
          fallbackVenueLabel
        } poker`
          .replace(/\s+/g, ' ')
          .trim();
        const discovered = await discoverVerifiedPokerWebsiteViaBing({
          query: bingSeriesQuery,
          venue: { name: fallbackVenueLabel || orgName, city: series.city, state: series.state },
          fetchImpl,
        });
        const candidateDiscoveredUrl = discovered?.crawlUrl || discovered?.originUrl || null;
        if (
          candidateDiscoveredUrl &&
          !isScraperDisqualifiedDomainOrOrg({
            url: candidateDiscoveredUrl,
            organizationName: orgName,
            vertical: 'poker_clubs',
          })
        ) {
          targetUrls.push(candidateDiscoveredUrl);
          resolutionSource = 'bing_rss_series_discovery';
        }
      }

      const primaryTargetUrl = targetUrls[0] || seriesPdfUrls[0] || null;

      // Check existing contact_email attribution against resolved target URL
      const rawExisting =
        primaryTargetUrl &&
        typeof series.contact_email === 'string' &&
        isEligibleScrapedOutreachEmail(series.contact_email, { sourceMethod: 'mailto' }) &&
        isAttributableOutreachEmail(series.contact_email, {
          websiteUrl: primaryTargetUrl,
          organizationName: orgName,
          sourceMethod: 'mailto',
        })
          ? series.contact_email.trim().toLowerCase()
          : null;

      let validExisting = rawExisting;
      if (validExisting && (dnsResolver !== null || !isMockedFetchImpl(fetchImpl))) {
        const mx = await verifyEmailDomainMxRecords(validExisting, {
          dnsResolver,
          adm: supabase,
        });
        if (!mx.valid) validExisting = null;
      }

      let crawled = null;
      let chosenTargetUrl = primaryTargetUrl;
      let subSource = null;
      let extractedFromPdf = false;

      if (validExisting && primaryTargetUrl) {
        crawled = {
          ok: true,
          finalUrl: primaryTargetUrl,
          primaryEmail: validExisting,
          primaryEmailMethod: 'existing_db',
          alternateEmails: [],
          mxVerified: true,
          phoneE164: null,
          city: series.city || null,
          state: series.state || null,
        };
      } else {
        for (const candidateUrl of targetUrls.slice(0, 2)) {
          const attempt = await crawlWebsiteForVerifiedContacts(candidateUrl, {
            fetchImpl,
            dnsResolver,
            adm: supabase,
            organizationName: orgName,
            timeoutMs: 2800,
            followContactPages: true,
          });
          chosenTargetUrl = attempt.finalUrl || candidateUrl;
          crawled = attempt;
          if (attempt.primaryEmail) break;
        }
      }

      // Inspect direct `.pdf` links in `structure_pdf_url` & `schedule_pdf_url` whenever HTML lacked a top TD/tournaments/poker role inbox
      if (
        seriesPdfUrls.length > 0 &&
        (!crawled?.primaryEmail || !isTopTdOrPokerRoleEmail(crawled.primaryEmail))
      ) {
        for (const pdfUrl of seriesPdfUrls.slice(0, 2)) {
          let pdfSiteOrigin = chosenTargetUrl || '';
          if (!pdfSiteOrigin) {
            try {
              pdfSiteOrigin = new URL(pdfUrl).origin;
            } catch {
              pdfSiteOrigin = '';
            }
          }
          if (!pdfSiteOrigin) continue;

          let hostForScore = '';
          try {
            hostForScore = new URL(pdfSiteOrigin).hostname.toLowerCase();
          } catch {
            hostForScore = '';
          }

          const pdfEmails = await extractAttributableEmailsFromPdfUrl(pdfUrl, {
            websiteUrl: pdfSiteOrigin,
            organizationName: orgName,
            fetchImpl,
            timeoutMs: 2800,
          });
          if (pdfEmails.length > 0) {
            const mergedCandidates = new Map();
            if (crawled?.primaryEmail) {
              mergedCandidates.set(crawled.primaryEmail, {
                email: crawled.primaryEmail,
                score: scoreCandidateEmail(crawled.primaryEmail, {
                  pageHost: hostForScore,
                  sourceMethod: crawled.primaryEmailMethod || 'mailto',
                }),
                sourceMethod: crawled.primaryEmailMethod || 'mailto',
              });
              for (const alt of crawled.alternateEmails || []) {
                mergedCandidates.set(alt, {
                  email: alt,
                  score: scoreCandidateEmail(alt, {
                    pageHost: hostForScore,
                    sourceMethod: crawled.primaryEmailMethod || 'body',
                  }),
                  sourceMethod: crawled.primaryEmailMethod || 'body',
                });
              }
            }
            for (const email of pdfEmails) {
              const score = scoreCandidateEmail(email, {
                pageHost: hostForScore,
                sourceMethod: 'pdf_structure',
              });
              const prev = mergedCandidates.get(email);
              if (!prev || score > prev.score) {
                mergedCandidates.set(email, { email, score, sourceMethod: 'pdf_structure' });
              }
            }
            const validRanked = await filterEmailsByMxValidity([...mergedCandidates.values()], {
              dnsResolver,
              fetchImpl,
              adm: supabase,
            });
            if (validRanked.length > 0) {
              const topWinner = validRanked[0];
              chosenTargetUrl = chosenTargetUrl || pdfSiteOrigin;
              const wonViaPdf = topWinner.sourceMethod === 'pdf_structure';
              if (wonViaPdf) {
                subSource = 'series_pdf_flyer';
                extractedFromPdf = true;
                resolutionSource = resolutionSource || 'series_pdf_flyer';
              }
              crawled = {
                ...(crawled || {}),
                ok: true,
                finalUrl: chosenTargetUrl,
                primaryEmail: topWinner.email,
                primaryEmailMethod: topWinner.sourceMethod,
                alternateEmails: validRanked.slice(1, 5).map((c) => c.email),
                mxVerified: true,
                city: series.city || crawled?.city || null,
                state: series.state || crawled?.state || null,
              };
              if (isTopTdOrPokerRoleEmail(topWinner.email)) break;
            }
          }
        }
      }

      // Fallback verified contact bridge from unclaimed host `poker_venues.email` when HTML/PDF crawl yields 0 emails
      if (
        !crawled?.primaryEmail &&
        hostVenue &&
        hostVenue.is_claimed !== true &&
        hostVenue.commander_enabled !== true &&
        typeof hostVenue.email === 'string' &&
        hostVenue.email.trim()
      ) {
        const candidateVenueEmail = hostVenue.email.trim().toLowerCase();
        const venueSiteUrl =
          normalizeNonBlockedCrawlCandidateUrl(hostVenue.website) ||
          chosenTargetUrl ||
          (candidateVenueEmail.includes('@')
            ? `https://${candidateVenueEmail.split('@')[1]}`
            : null);
        const isEligibleVenueFallback =
          Boolean(venueSiteUrl) &&
          isEligibleScrapedOutreachEmail(candidateVenueEmail, { sourceMethod: 'mailto' }) &&
          !isScraperDisqualifiedDomainOrOrg({
            url: venueSiteUrl,
            organizationName: hostVenue.name || orgName,
            vertical: 'poker_clubs',
            email: candidateVenueEmail,
          }) &&
          !isScraperDisqualifiedDomainOrOrg({
            url: venueSiteUrl,
            organizationName: orgName,
            vertical: 'poker_clubs',
            email: candidateVenueEmail,
          }) &&
          (isAttributableOutreachEmail(candidateVenueEmail, {
            websiteUrl: venueSiteUrl,
            organizationName: hostVenue.name || orgName,
            sourceMethod: 'host_venue_email',
          }) ||
            (chosenTargetUrl &&
              isAttributableOutreachEmail(candidateVenueEmail, {
                websiteUrl: chosenTargetUrl,
                organizationName: [orgName, hostVenue.name].filter(Boolean).join(' '),
                sourceMethod: 'host_venue_email',
              })));

        if (isEligibleVenueFallback) {
          let mxOk = true;
          if (dnsResolver !== null || !isMockedFetchImpl(fetchImpl)) {
            const mx = await verifyEmailDomainMxRecords(candidateVenueEmail, {
              dnsResolver,
              adm: supabase,
            });
            mxOk = mx.valid !== false;
          }
          if (mxOk) {
            chosenTargetUrl =
              normalizeNonBlockedCrawlCandidateUrl(hostVenue.website) ||
              chosenTargetUrl ||
              venueSiteUrl;
            resolutionSource = resolutionSource || 'host_venue_email';
            subSource = 'host_venue_email';
            crawled = {
              ...(crawled || {}),
              ok: true,
              finalUrl: chosenTargetUrl,
              primaryEmail: candidateVenueEmail,
              primaryEmailMethod: 'host_venue_email',
              alternateEmails: crawled?.alternateEmails || [],
              mxVerified: true,
              city: series.city || hostVenue.city || crawled?.city || null,
              state: series.state || hostVenue.state || crawled?.state || null,
              hostVenueName: hostVenue.name || null,
            };
          }
        }
      }

      // Re-run orgName sanitizer once final website URL & hostVenue.name are known ("$30K" -> "Spades Social")
      orgName = sanitizeProspectOrganizationName(
        series.series_name,
        fallbackVenueLabel,
        crawled?.finalUrl || chosenTargetUrl || hostVenue?.website || initialSiteHint
      )
        .trim()
        .slice(0, 140);

      return {
        series,
        orgName,
        hostVenueName: hostVenue?.name || series.venue_name || null,
        targetUrl: chosenTargetUrl,
        resolutionSource,
        subSource,
        extractedFromPdf,
        crawled,
      };
    })
  );

  for (const {
    series,
    orgName,
    hostVenueName,
    targetUrl,
    resolutionSource,
    subSource,
    extractedFromPdf,
    crawled,
  } of crawledBatch) {
    scanned += 1;
    if (extractedFromPdf) pdfEmailsExtractedCount += 1;
    const rawFoundEmail = crawled?.primaryEmail || null;
    const effectiveSiteUrl = crawled?.finalUrl || targetUrl || '';
    const isDisqualifiedSeriesTarget = Boolean(
      rawFoundEmail &&
        isScraperDisqualifiedDomainOrOrg({
          url: effectiveSiteUrl,
          organizationName: orgName,
          vertical: 'poker_clubs',
          email: rawFoundEmail,
        })
    );
    const foundEmail = isDisqualifiedSeriesTarget ? null : rawFoundEmail;
    const buyingWindowTier =
      buyingWindowTierById.get(series.id) ??
      scorePreEventBuyingWindowPriority(series.start_date, refDate);

    if (!dryRun) {
      const patch = {
        last_outreach_crawled_at: nowIso,
        outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION,
        ...(foundEmail && !series.contact_email ? { contact_email: foundEmail } : {}),
      };
      await safeUpdateTableWithPhase14Fallback(supabase, 'poker_series', 'id', series.id, patch);
    }

    if (!foundEmail || !targetUrl) continue;
    emailsExtracted += 1;

    if (dryRun) {
      items.push({
        seriesId: series.id,
        seriesName: orgName,
        organizationName: orgName,
        email: foundEmail,
        alternateEmails: crawled.alternateEmails || [],
        website: crawled.finalUrl || targetUrl,
        sourceType: 'poker_series_website',
        ...(subSource ? { subSource } : {}),
        resolutionSource,
        seriesStartDate: series.start_date || null,
        buyingWindowTier,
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
        seriesName: orgName,
        rawSeriesName: series.series_name || null,
        tour: series.tour || series.tour_code || null,
        startDate: series.start_date || null,
        seriesStartDate: series.start_date || null,
        buyingWindowTier,
        resolutionSource,
        extractionMethod: crawled.primaryEmailMethod || 'website',
        ...(subSource ? { subSource } : {}),
        ...(crawled.hostVenueName || hostVenueName
          ? { hostVenueName: crawled.hostVenueName || hostVenueName }
          : {}),
      },
      nowIso,
    });

    if (enq.queued) {
      queuedCount += 1;
      items.push(enq);
    }
  }

  return { scanned, emailsExtracted, queuedCount, pdfEmailsExtractedCount, items };
}

const TOUR_REGISTRY_DEEP_SUBPAGE_PATHS = Object.freeze([
  '/contact',
  '/contact-us',
  '/about',
  '/host-a-league',
  '/venue-owners',
  '/partners',
]);

/**
 * PIPELINE 2B: `public.tour_source_registry` Official Tour Contact Crawler (`#1`).
 * Skips `scrape_status = 'defunct'`, crawls BOTH `official_website` and `schedule_url`
 * across `/contact`, `/contact-us`, `/about`, `/host-a-league`, `/venue-owners`, `/partners`
 * (excluding blocked mega-competitors/aggregators), and runs a 1-query off-site
 * `"@<tourdomain>"` public snippet search rescue before marking a tour zero-email.
 */
export async function crawlPokerTourRegistryForOutreach(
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
  let tourResult;
  try {
    tourResult = await supabase
      .from('tour_source_registry')
      .select(
        'id, tour_code, tour_name, tour_type, official_website, schedule_url, alternate_urls, headquarters, scrape_status, is_active, contact_email, last_outreach_crawled_at, outreach_extractor_version'
      )
      .eq('is_active', true)
      .order('last_outreach_crawled_at', { ascending: true, nullsFirst: true })
      .limit(Math.max(25, safeBatch * 4));
    if (tourResult?.error) {
      tourResult = await supabase
        .from('tour_source_registry')
        .select(
          'id, tour_code, tour_name, tour_type, official_website, schedule_url, alternate_urls, headquarters, is_active, contact_email, last_outreach_crawled_at, outreach_extractor_version'
        )
        .eq('is_active', true)
        .order('last_outreach_crawled_at', { ascending: true, nullsFirst: true })
        .limit(Math.max(25, safeBatch * 4));
    }
  } catch {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  if (tourResult?.error || !Array.isArray(tourResult?.data) || tourResult.data.length === 0) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  const skippedDefunctIds = [];
  const eligibleTours = tourResult.data
    .filter((row) => {
      if (!row || row.id == null || row.is_active === false) return false;
      if (String(row.scrape_status || '').trim().toLowerCase() === 'defunct') {
        if (!row.last_outreach_crawled_at) skippedDefunctIds.push(row.id);
        return false;
      }
      const hasContact =
        typeof row.contact_email === 'string' && row.contact_email.trim().length > 4;
      const prevVersion = Number(row.outreach_extractor_version || 0);
      if (!row.last_outreach_crawled_at) return true;
      return !hasContact && prevVersion < CURRENT_OUTREACH_EXTRACTOR_VERSION;
    })
    .slice(0, safeBatch);

  if (!dryRun && skippedDefunctIds.length > 0) {
    // in-list: bounded skipped defunct tour registry IDs capped at 25
    await Promise.resolve(
      supabase
        .from('tour_source_registry')
        .update({
          last_outreach_crawled_at: nowIso,
          outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION,
        })
        .in('id', skippedDefunctIds.slice(0, 25))
        .select('id')
    ).catch(() => null);
  }

  if (eligibleTours.length === 0) {
    return { scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  let scanned = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  const crawledTours = await Promise.all(
    eligibleTours.map(async (tourRow) => {
      const rawOrgName = String(tourRow.tour_name || tourRow.tour_code || 'Poker Tour')
        .trim()
        .slice(0, 140);
      const tourType = String(tourRow.tour_type || '').toLowerCase();
      const targetVertical =
        tourType === 'charity'
          ? 'charities'
          : tourType === 'grassroots'
            ? 'bar_leagues'
            : 'poker_clubs';
      const urls = collectTourRegistryCandidateUrls(tourRow).filter(
        (u) =>
          !isScraperDisqualifiedDomainOrOrg({
            url: u,
            organizationName: rawOrgName,
            vertical: targetVertical,
          })
      );
      const orgName = sanitizeProspectOrganizationName(rawOrgName, '', urls[0] || '')
        .trim()
        .slice(0, 140);

      let crawled = null;
      let targetUrl = urls[0] || null;
      let subSource = null;

      if (
        !isScraperDisqualifiedDomainOrOrg({
          organizationName: orgName,
          vertical: targetVertical,
        })
      ) {
        for (const candidateUrl of urls.slice(0, 3)) {
          const res = await crawlWebsiteForVerifiedContacts(candidateUrl, {
            fetchImpl,
            dnsResolver,
            adm: supabase,
            organizationName: orgName,
            timeoutMs: 2800,
            followContactPages: true,
            extraSubpagePaths: TOUR_REGISTRY_DEEP_SUBPAGE_PATHS,
            maxSubpages: 6,
          });
          targetUrl = res.finalUrl || candidateUrl;
          crawled = res;
          if (res.primaryEmail) break;
        }

        // If 0 direct emails found across official_website, schedule_url & /host-a-league subpages,
        // run a 1-query off-site "@<tourdomain>" public snippet search rescue!
        if (!crawled?.primaryEmail && targetUrl && typeof fetchImpl === 'function') {
          let tourDomain = '';
          try {
            tourDomain = registrableDomainApprox(new URL(targetUrl).hostname);
          } catch {
            tourDomain = '';
          }
          if (
            tourDomain &&
            tourDomain.includes('.') &&
            !PERSONAL_MAILBOX_DOMAINS.has(tourDomain) &&
            !BLOCKED_EMAIL_DOMAINS.has(tourDomain) &&
            !isScraperDisqualifiedDomainOrOrg({
              domain: tourDomain,
              url: targetUrl,
              organizationName: orgName,
              vertical: targetVertical,
            })
          ) {
            const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(
              `"@${tourDomain}" poker OR league OR contact`
            )}`;
            try {
              const resp = await fetchImpl(rssUrl, {
                method: 'GET',
                headers: {
                  Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
                  'User-Agent': CRAWLER_USER_AGENT,
                },
                signal: AbortSignal.timeout(2600),
              });
              if (resp?.ok) {
                const xml = String((await resp.text()) || '');
                const rssItems = extractDomainSearchRssItems(xml);
                const snippetCandidates = new Map();
                for (const item of rssItems) {
                  const blob = `${item.title} ${item.description}`.replace(
                    /\b([a-z0-9._%+-]{1,48})\s*(?:\[at\]|\(at\))\s*([a-z0-9.-]{2,80})\s*(?:\[dot\]|\(dot\)|\.)\s*([a-z]{2,10})\b/gi,
                    '$1@$2.$3'
                  );
                  const tokenRe =
                    /\b([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{3,120}\.[a-zA-Z]{2,10})\b/g;
                  let em;
                  while ((em = tokenRe.exec(blob)) !== null) {
                    const clean = em[1].trim().toLowerCase();
                    const candDom = clean.slice(clean.lastIndexOf('@') + 1);
                    if (candDom !== tourDomain && !candDom.endsWith(`.${tourDomain}`)) continue;
                    if (
                      !isEligibleScrapedOutreachEmail(clean, {
                        pageHost: tourDomain,
                        sourceMethod: 'domain_search_rescue',
                      }) ||
                      !isAttributableOutreachEmail(clean, {
                        websiteUrl: targetUrl,
                        organizationName: orgName,
                        sourceMethod: 'domain_search_rescue',
                      })
                    ) {
                      continue;
                    }
                    const score = scoreCandidateEmail(clean, {
                      pageHost: tourDomain,
                      sourceMethod: 'domain_search_rescue',
                    });
                    const prev = snippetCandidates.get(clean);
                    if (!prev || score > prev.score) {
                      snippetCandidates.set(clean, {
                        email: clean,
                        score,
                        sourceMethod: 'domain_search_rescue',
                      });
                    }
                  }
                }
                if (snippetCandidates.size > 0) {
                  const validTourEmails = await filterEmailsByMxValidity(
                    [...snippetCandidates.values()],
                    { dnsResolver, fetchImpl, adm: supabase }
                  );
                  if (validTourEmails.length > 0) {
                    subSource = 'domain_search_rescue';
                    crawled = {
                      ...(crawled || {}),
                      ok: true,
                      finalUrl: targetUrl,
                      primaryEmail: validTourEmails[0].email,
                      primaryEmailMethod: 'domain_search_rescue',
                      alternateEmails: validTourEmails.slice(1, 5).map((c) => c.email),
                      mxVerified: true,
                    };
                  }
                }
              }
            } catch {
              /* non-fatal off-site tour domain search */
            }
          }
        }
      }

      return { tourRow, orgName, targetUrl, subSource, crawled };
    })
  );

  for (const { tourRow, orgName, targetUrl, subSource, crawled } of crawledTours) {
    scanned += 1;
    const tourType = String(tourRow.tour_type || '').toLowerCase();
    const targetVertical =
      tourType === 'charity'
        ? 'charities'
        : tourType === 'grassroots'
          ? 'bar_leagues'
          : 'poker_clubs';
    const rawFoundEmail = crawled?.primaryEmail || null;
    const isDisqualifiedTour = Boolean(
      isScraperDisqualifiedDomainOrOrg({
        url: crawled?.finalUrl || targetUrl || '',
        organizationName: orgName,
        vertical: targetVertical,
        email: rawFoundEmail || '',
      })
    );
    const foundEmail = isDisqualifiedTour ? null : rawFoundEmail;

    if (!dryRun) {
      const patch = {
        last_outreach_crawled_at: nowIso,
        outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION,
        ...(foundEmail && !tourRow.contact_email ? { contact_email: foundEmail } : {}),
      };
      await safeUpdateTableWithPhase14Fallback(
        supabase,
        'tour_source_registry',
        'id',
        tourRow.id,
        patch
      );
    }

    if (!foundEmail || !targetUrl) continue;
    emailsExtracted += 1;

    const hqGeo = extractGeoFromPokerText(String(tourRow.headquarters || ''));

    if (dryRun) {
      items.push({
        tourId: tourRow.id,
        tourCode: tourRow.tour_code || null,
        tourName: orgName,
        email: foundEmail,
        alternateEmails: crawled.alternateEmails || [],
        website: crawled.finalUrl || targetUrl,
        sourceType: 'poker_tour_registry',
        ...(subSource ? { subSource } : {}),
        dryRun: true,
      });
      continue;
    }

    const enq = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
      email: foundEmail,
      alternateEmails: crawled.alternateEmails || [],
      mxVerified: crawled.mxVerified !== false,
      contactFormUrl: crawled.contactFormUrl || null,
      phoneE164: crawled.phoneE164 || null,
      prospectName: orgName,
      organizationName: orgName,
      vertical: targetVertical,
      sourceType: 'poker_tour_registry',
      sourceUrl: crawled.finalUrl || targetUrl,
      websiteUrl: crawled.finalUrl || targetUrl,
      city: crawled.city || hqGeo?.city || null,
      state: crawled.state || hqGeo?.state || null,
      whaleScore: 93,
      extraMetadata: {
        tourCode: tourRow.tour_code || null,
        tourName: orgName,
        tourType: tourRow.tour_type || null,
        extractionMethod: crawled.primaryEmailMethod || 'website',
        ...(subSource ? { subSource } : {}),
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
 *   empty `outboundOrgUrls` (`#4`), enforcing semantic nonprofit/poker page verification (`#5`)
 *   and destination-website true organization name resolution (`#4`).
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
        const leadOrgHint = extractOrganizationTitleFromLead(
          row.raw_text || '',
          row.author_handle || ''
        );

        // 1. Check inline `raw_text` email first (with MX verification!)
        if (inlineExtracted.scoredCandidates?.length > 0) {
          const validInline = await filterEmailsByMxValidity(inlineExtracted.scoredCandidates, {
            dnsResolver,
            fetchImpl,
            adm: supabase,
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
              homepageHtml: '',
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
              adm: supabase,
              organizationName: leadOrgHint,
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
                homepageHtml: creatorCrawl.homepageHtml || '',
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
                  adm: supabase,
                  organizationName: leadOrgHint,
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
                    homepageHtml: hopCrawl.homepageHtml || '',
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
            homepageHtml: '',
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
              homepageHtml: '',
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
            homepageHtml: '',
            city: row.city || null,
            state: row.state || null,
            method: 'invalid_url',
            isCreatorRow: false,
          };
        }

        const firstCrawl = await crawlWebsiteForVerifiedContacts(candidateUrl, {
          fetchImpl,
          dnsResolver,
          adm: supabase,
          organizationName: leadOrgHint,
          timeoutMs: 2800,
          followContactPages: !isNewsOrAggregatorUrl(candidateUrl),
        });

        const requiresCharityOrPokerSignal =
          row.vertical === 'charities' || isNewsOrAggregatorUrl(postUrl);

        // 4. Hop from news article / Meetup / Eventbrite page to outbound organizer domain
        const isEventListingHost =
          postHost === 'meetup.com' ||
          postHost.endsWith('.meetup.com') ||
          postHost === 'eventbrite.com' ||
          postHost.endsWith('.eventbrite.com');
        const requiresCommercialPageSignals =
          isEventListingHost ||
          row.platform === 'meetup' ||
          row.platform === 'eventbrite' ||
          row.source_kind === 'website_scrape';

        if (
          (!firstCrawl.primaryEmail ||
            isNewsOrAggregatorUrl(firstCrawl.finalUrl || candidateUrl) ||
            isEventListingHost) &&
          Array.isArray(firstCrawl.outboundOrgUrls) &&
          firstCrawl.outboundOrgUrls.length > 0
        ) {
          const isNewsHop = isNewsOrAggregatorUrl(postUrl) || isNewsOrAggregatorUrl(candidateUrl);
          const cleanLeadEntity =
            leadOrgHint && !isAggregatorPublisherOrgName(leadOrgHint) ? leadOrgHint : '';
          for (const extOrgUrl of firstCrawl.outboundOrgUrls.slice(0, 2)) {
            if (
              isScraperDisqualifiedDomainOrOrg({
                url: extOrgUrl,
                organizationName: leadOrgHint,
                vertical: row.vertical,
              })
            ) {
              continue;
            }
            const orgCrawl = await crawlWebsiteForVerifiedContacts(extOrgUrl, {
              fetchImpl,
              dnsResolver,
              adm: supabase,
              organizationName: leadOrgHint,
              timeoutMs: 2600,
              followContactPages: true,
            });
            const resolvedHopUrl = orgCrawl.finalUrl || extOrgUrl;
            const hopPageTitle = extractHtmlPageTitleOrHeading(orgCrawl.homepageHtml);
            if (
              isNewsHop &&
              cleanLeadEntity &&
              !verifyEntityMatchesDiscoveredDomain(cleanLeadEntity, resolvedHopUrl, hopPageTitle, {
                city: row.city || orgCrawl.city || '',
                html: orgCrawl.homepageHtml || '',
              })
            ) {
              continue;
            }
            if (
              orgCrawl.primaryEmail &&
              !isScraperDisqualifiedDomainOrOrg({
                url: resolvedHopUrl,
                organizationName: leadOrgHint,
                vertical: row.vertical,
                email: orgCrawl.primaryEmail,
              }) &&
              (!requiresCharityOrPokerSignal ||
                hasNonprofitOrPokerPageSignals(orgCrawl.homepageHtml, leadOrgHint)) &&
              (!requiresCommercialPageSignals ||
                hasCommercialProspectPageSignals(orgCrawl.homepageHtml, row.vertical))
            ) {
              return {
                row,
                email: orgCrawl.primaryEmail,
                alternateEmails: orgCrawl.alternateEmails || [],
                mxVerified: orgCrawl.mxVerified !== false,
                phoneE164: orgCrawl.phoneE164,
                orgWebsite: resolvedHopUrl,
                homepageHtml: orgCrawl.homepageHtml || '',
                city: row.city || orgCrawl.city,
                state: row.state || orgCrawl.state,
                method: `outbound_org_${orgCrawl.primaryEmailMethod || 'website'}`,
                isCreatorRow: false,
                isEventListingHost,
              };
            }
          }
        }

        // 5. Google News JS/redirect wrapper fallback hop via 1 lightweight Bing RSS search (#4, #5)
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
          const orgTitle = leadOrgHint;
          if (
            orgTitle &&
            !isAggregatorPublisherOrgName(orgTitle) &&
            typeof fetchImpl === 'function' &&
            !isScraperDisqualifiedDomainOrOrg({
              organizationName: orgTitle,
              vertical: row.vertical,
            })
          ) {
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
                  if (
                    isScraperDisqualifiedDomainOrOrg({
                      url: hit.url,
                      organizationName: orgTitle,
                      vertical: row.vertical,
                    })
                  ) {
                    continue;
                  }
                  const orgCrawl = await crawlWebsiteForVerifiedContacts(hit.url, {
                    fetchImpl,
                    dnsResolver,
                    adm: supabase,
                    organizationName: orgTitle,
                    timeoutMs: 2600,
                    followContactPages: true,
                  });
                  const resolvedBingHopUrl = orgCrawl.finalUrl || hit.url;
                  const bingHopTitle =
                    extractHtmlPageTitleOrHeading(orgCrawl.homepageHtml) || hit.title || '';
                  if (
                    !verifyEntityMatchesDiscoveredDomain(
                      orgTitle,
                      resolvedBingHopUrl,
                      bingHopTitle,
                      {
                        city: row.city || orgCrawl.city || '',
                        html: orgCrawl.homepageHtml || '',
                      }
                    )
                  ) {
                    continue;
                  }
                  if (
                    orgCrawl.primaryEmail &&
                    !isScraperDisqualifiedDomainOrOrg({
                      url: resolvedBingHopUrl,
                      organizationName: orgTitle,
                      vertical: row.vertical,
                      email: orgCrawl.primaryEmail,
                    }) &&
                    hasNonprofitOrPokerPageSignals(orgCrawl.homepageHtml, orgTitle) &&
                    hasCommercialProspectPageSignals(orgCrawl.homepageHtml, row.vertical)
                  ) {
                    return {
                      row,
                      email: orgCrawl.primaryEmail,
                      alternateEmails: orgCrawl.alternateEmails || [],
                      mxVerified: orgCrawl.mxVerified !== false,
                      phoneE164: orgCrawl.phoneE164,
                      orgWebsite: resolvedBingHopUrl,
                      homepageHtml: orgCrawl.homepageHtml || '',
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

        if (
          firstCrawl.primaryEmail &&
          !isNewsOrAggregatorUrl(firstCrawl.finalUrl || candidateUrl) &&
          !isScraperDisqualifiedDomainOrOrg({
            url: firstCrawl.finalUrl || candidateUrl,
            organizationName: leadOrgHint,
            vertical: row.vertical,
            email: firstCrawl.primaryEmail,
          }) &&
          (!requiresCharityOrPokerSignal ||
            hasNonprofitOrPokerPageSignals(firstCrawl.homepageHtml, leadOrgHint)) &&
          (!requiresCommercialPageSignals ||
            hasCommercialProspectPageSignals(firstCrawl.homepageHtml, row.vertical))
        ) {
          return {
            row,
            email: firstCrawl.primaryEmail,
            alternateEmails: firstCrawl.alternateEmails || [],
            mxVerified: firstCrawl.mxVerified !== false,
            phoneE164: firstCrawl.phoneE164,
            orgWebsite: firstCrawl.finalUrl || candidateUrl,
            homepageHtml: firstCrawl.homepageHtml || '',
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
          homepageHtml: '',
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
        homepageHtml,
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

      const candidateOrgFromLead =
        extractOrganizationTitleFromLead(row.raw_text || '', row.author_handle || '') ||
        (!isAggregatorPublisherOrgName(row.author_handle) ? row.author_handle : '') ||
        '';
      const orgTitle = isCreatorRow
        ? candidateOrgFromLead || 'Poker Creator'
        : resolveTrueOrganizationNameFromHtml(
            homepageHtml || '',
            candidateOrgFromLead,
            orgWebsite || row.post_url
          );

      const rawVertical = isCreatorRow ? 'creators' : row.vertical || 'charities';
      const resolvedVertical = resolveCommercialOrCharityVertical({
        vertical: rawVertical,
        organizationName: orgTitle,
        text: `${row.raw_text || ''} ${
          homepageHtml ? extractVisibleTextAndMetaFromHtml(homepageHtml).slice(0, 2000) : ''
        }`,
      });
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

      if (
        isScraperDisqualifiedDomainOrOrg({
          url: orgWebsite || row.post_url,
          organizationName: orgTitle,
          vertical: resolvedVertical,
          email,
        })
      ) {
        continue;
      }
      if (
        (resolvedSourceType === 'meetup_event_website' ||
          resolvedSourceType === 'public_web_scrape') &&
        homepageHtml &&
        !hasCommercialProspectPageSignals(homepageHtml, resolvedVertical)
      ) {
        continue;
      }
      emailsExtracted += 1;

      if (dryRun) {
        items.push({
          socialLeadId: row.id,
          organizationName: orgTitle,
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
          homepageHtml: homepageHtml || '',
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
 * PIPELINE 4: Active ProPublica IRS `501(c)(3)` & Fraternal Lodge Discovery (`#5`, `#11`).
 * Uses `selectHourlyMetroQueryShard(referenceDate, { shardsPerHour: 1 })` to select
 * the current US metro, queries ProPublica Nonprofits API v2 across fraternal &
 * charity poker lodge terms, matches poker/casino-night host organizations via
 * Bing RSS, enforces `hasNonprofitOrPokerPageSignals` so industrial lookalikes
 * (`trumbull-mfg.com`) are rejected, and enqueues with `sourceType: 'propublica_nonprofit'`.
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
          (o) =>
            o &&
            typeof o.name === 'string' &&
            o.name.trim().length >= 3 &&
            !isScraperDisqualifiedDomainOrOrg({
              organizationName: o.name,
              vertical: 'charities',
            })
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
          if (
            isScraperDisqualifiedDomainOrOrg({
              url: hit.url,
              organizationName: cleanOrgName,
              vertical: 'charities',
            })
          ) {
            continue;
          }
          const crawled = await crawlWebsiteForVerifiedContacts(hit.url, {
            fetchImpl,
            dnsResolver,
            adm: supabase,
            organizationName: cleanOrgName,
            timeoutMs: 2600,
            followContactPages: true,
          });
          const resolvedCharityUrl = crawled.finalUrl || hit.url;
          const charityPageTitle =
            extractHtmlPageTitleOrHeading(crawled.homepageHtml) || hit.title || '';
          if (
            !verifyEntityMatchesDiscoveredDomain(cleanOrgName, resolvedCharityUrl, charityPageTitle, {
              city: org.city || metro.city || '',
              html: crawled.homepageHtml || '',
            }) ||
            !pageIsThisOrganization(crawled.homepageHtml, { name: cleanOrgName, city: org.city || metro.city })
          ) {
            continue;
          }
          if (
            isScraperDisqualifiedDomainOrOrg({
              url: resolvedCharityUrl,
              organizationName: cleanOrgName,
              vertical: 'charities',
              email: crawled.primaryEmail || '',
            })
          ) {
            continue;
          }
          if (
            !hasNonprofitOrPokerPageSignals(crawled.homepageHtml, cleanOrgName) ||
            !hasCommercialProspectPageSignals(crawled.homepageHtml, 'charities')
          ) {
            continue;
          }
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
        pageProof: true,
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
 * across all 64 US Metros (`#17a`, `#4`).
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
          const inferredVertical = inferOrganizerHarvestVertical(combined, tpl.vertical);
          if (
            !hit.isEventPlatform &&
            isScraperDisqualifiedDomainOrOrg({
              url: hit.url,
              organizationName: hit.title || '',
              vertical: inferredVertical,
            })
          ) {
            continue;
          }
          seenTargetKeys.add(key);
          discoveredTargets.push({
            ...hit,
            vertical: inferredVertical,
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
        adm: supabase,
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
          if (
            isScraperDisqualifiedDomainOrOrg({
              url: extUrl,
              vertical: target.vertical,
            })
          ) {
            continue;
          }
          const extCrawled = await crawlWebsiteForVerifiedContacts(extUrl, {
            fetchImpl,
            dnsResolver,
            adm: supabase,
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

    const resolvedSiteUrl = crawled.finalUrl || target.url;
    const rawTitleSegment = cleanXmlOrHtmlToPlainText(target.title || '')
      .split(/\s+[|-]\s+/)[0]
      .trim()
      .slice(0, 120);
    const orgName = resolveTrueOrganizationNameFromHtml(
      crawled.homepageHtml || '',
      rawTitleSegment,
      resolvedSiteUrl
    );
    const effectiveVertical = resolveCommercialOrCharityVertical({
      vertical: target.vertical,
      organizationName: orgName,
      text: `${target.title || ''} ${target.snippet || ''} ${
        crawled.homepageHtml
          ? extractVisibleTextAndMetaFromHtml(crawled.homepageHtml).slice(0, 2000)
          : ''
      }`,
    });

    if (
      isScraperDisqualifiedDomainOrOrg({
        url: resolvedSiteUrl,
        organizationName: orgName,
        vertical: effectiveVertical,
        email: crawled.primaryEmail,
      })
    ) {
      continue;
    }
    if (!hasCommercialProspectPageSignals(crawled.homepageHtml || '', effectiveVertical)) {
      continue;
    }
    emailsExtracted += 1;

    if (dryRun) {
      items.push({
        url: resolvedSiteUrl,
        organizationName: orgName,
        email: crawled.primaryEmail,
        alternateEmails: crawled.alternateEmails || [],
        vertical: effectiveVertical,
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
        vertical: effectiveVertical,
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
            vertical: toDbGrowthVertical(effectiveVertical),
            language: 'en',
            platform: platformForDb,
            source_kind:
              target.sourceType === 'meetup_event_website' ? 'event_feed' : 'venue_b2b',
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
          { onConflict: 'platform,normalized_handle,post_url' }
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
      vertical: effectiveVertical,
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
        homepageHtml: crawled.homepageHtml || '',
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
 * PIPELINE 6: Multi-Venue Bar-Poker Network & State Charitable-Gaming Supplier Discovery (`#11`).
 * Rotates curated Bing RSS queries across multi-venue free bar-poker league networks
 * (`"bar poker league" "locations" "contact"`, `"pub poker league" "host a game"`,
 * `"free poker league" "bars" "schedule"`) and state charitable-gaming / millionaire-party /
 * Monte Carlo suppliers across `MI, IL, OH, IN, NH, MN, ND, VA`, verifying
 * `hasNonprofitOrPokerPageSignals` and enqueueing under `source_type: 'bar_league_network'`
 * or `'charitable_gaming_supplier'`.
 */
export async function discoverBarLeagueNetworksAndCharitableSuppliers(
  supabase,
  {
    referenceDate = new Date(),
    maxSitesToCrawl = 4,
    queries = null,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
    nowIso,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || typeof fetchImpl !== 'function') {
    return { queriesRun: 0, sitesCrawled: 0, emailsExtracted: 0, queuedCount: 0, items: [] };
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const resolvedNowIso = typeof nowIso === 'string' && nowIso ? nowIso : refDate.toISOString();
  const hourIndex = Math.floor(
    (Number.isNaN(refDate.getTime()) ? 0 : refDate.getTime()) / (60 * 60 * 1000)
  );

  let selectedQueries;
  if (Array.isArray(queries) && queries.length > 0) {
    selectedQueries = queries;
  } else {
    const barTemplates = BAR_NETWORK_AND_CHARITABLE_SUPPLIER_QUERIES.filter(
      (q) => q.sourceType === 'bar_league_network'
    );
    const supplierTemplates = BAR_NETWORK_AND_CHARITABLE_SUPPLIER_QUERIES.filter(
      (q) => q.sourceType === 'charitable_gaming_supplier'
    );
    const barChoice =
      barTemplates[((hourIndex % barTemplates.length) + barTemplates.length) % barTemplates.length];
    const supplierChoice =
      supplierTemplates[
        ((hourIndex % supplierTemplates.length) + supplierTemplates.length) %
          supplierTemplates.length
      ];
    selectedQueries = [barChoice, supplierChoice].filter(Boolean);
  }

  const discoveredTargets = [];
  const seenOrigins = new Set();
  let queriesRun = 0;

  for (const spec of selectedQueries) {
    if (!spec?.query) continue;
    queriesRun += 1;
    const rssUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(spec.query)}`;
    try {
      const resp = await fetchImpl(rssUrl, {
        headers: {
          Accept: 'application/rss+xml,application/xml,text/xml,*/*;q=0.8',
          'User-Agent': CRAWLER_USER_AGENT,
        },
        signal: AbortSignal.timeout(2800),
      });
      if (!resp?.ok) continue;
      const xml = await resp.text();
      const hits = parseDuckDuckGoOrBingWebResults(xml, { allowEventHosts: false });
      for (const hit of hits) {
        let originKey = '';
        try {
          originKey = new URL(hit.url).origin;
        } catch {
          continue;
        }
        if (seenOrigins.has(originKey)) continue;
        const combined = `${hit.title} ${hit.snippet}`;
        if (
          combined.trim() &&
          (isAgilePlanningPokerNoise(combined) || isNonPokerHarvestNoise(combined))
        ) {
          continue;
        }
        seenOrigins.add(originKey);
        discoveredTargets.push({
          ...hit,
          vertical: spec.vertical || 'bar_leagues',
          sourceType:
            spec.sourceType === 'charitable_gaming_supplier'
              ? 'charitable_gaming_supplier'
              : 'bar_league_network',
          state: spec.state || null,
          query: spec.query,
        });
      }
    } catch {
      /* non-fatal Bing RSS query */
    }
  }

  const boundedTargets = discoveredTargets.slice(
    0,
    Math.max(1, Math.min(8, Number(maxSitesToCrawl) || 4))
  );

  let sitesCrawled = 0;
  let emailsExtracted = 0;
  let queuedCount = 0;
  const items = [];

  const crawledTargets = await Promise.all(
    boundedTargets.map(async (target) => {
      const crawled = await crawlWebsiteForVerifiedContacts(target.url, {
        fetchImpl,
        dnsResolver,
        adm: supabase,
        timeoutMs: 2800,
        followContactPages: true,
      });
      return { target, crawled };
    })
  );

  for (const { target, crawled } of crawledTargets) {
    sitesCrawled += 1;
    if (!crawled.primaryEmail) continue;
    if (!hasNonprofitOrPokerPageSignals(crawled.homepageHtml, target.title || '')) {
      continue;
    }
    emailsExtracted += 1;

    const resolvedSiteUrl = crawled.finalUrl || target.url;
    const rawTitleSeg = cleanXmlOrHtmlToPlainText(target.title || '')
      .split(/\s+[|-]\s+/)[0]
      .trim()
      .slice(0, 120);
    const orgName = resolveTrueOrganizationNameFromHtml(
      crawled.homepageHtml || '',
      rawTitleSeg,
      resolvedSiteUrl
    );
    const effectiveVertical = resolveCommercialOrCharityVertical({
      vertical: target.vertical,
      organizationName: orgName,
      text: `${target.title || ''} ${target.snippet || ''} ${
        crawled.homepageHtml
          ? extractVisibleTextAndMetaFromHtml(crawled.homepageHtml).slice(0, 2000)
          : ''
      }`,
    });
    if (
      isScraperDisqualifiedDomainOrOrg({
        url: resolvedSiteUrl,
        organizationName: orgName,
        vertical: effectiveVertical,
        email: crawled.primaryEmail,
      })
    ) {
      emailsExtracted -= 1;
      continue;
    }
    const resolvedState = normalizeUsStateCode(crawled.state || target.state);

    if (dryRun) {
      items.push({
        url: resolvedSiteUrl,
        organizationName: orgName,
        email: crawled.primaryEmail,
        alternateEmails: crawled.alternateEmails || [],
        vertical: effectiveVertical,
        sourceType: target.sourceType,
        state: resolvedState,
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
      prospectName: orgName,
      organizationName: orgName,
      vertical: effectiveVertical,
      sourceType: target.sourceType,
      sourceUrl: target.url,
      websiteUrl: resolvedSiteUrl,
      city: crawled.city || null,
      state: resolvedState,
      whaleScore: target.sourceType === 'charitable_gaming_supplier' ? 94 : 91,
      extraMetadata: {
        discoveryQuery: target.query,
        extractionMethod: crawled.primaryEmailMethod || 'website',
        homepageHtml: crawled.homepageHtml || '',
      },
      nowIso: resolvedNowIso,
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

function raceWithDeadlineSignal(promise, fallbackFactory, signal) {
  if (signal?.aborted) {
    return Promise.resolve(fallbackFactory());
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      resolve(fallbackFactory());
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
    Promise.resolve(promise)
      .then((val) => {
        signal?.removeEventListener?.('abort', onAbort);
        resolve(val);
      })
      .catch((err) => {
        signal?.removeEventListener?.('abort', onAbort);
        reject(err);
      });
  });
}

/**
 * Orchestrates all autonomous scraping, missing-website discovery, self-healing,
 * Facebook rescue, off-site `@<domain>` search rescue, PDF structure sheet extraction,
 * tour registry, bar-league network & state charitable-gaming supplier discovery,
 * MX verification, and outreach-enqueue pipelines concurrently within a hard `38,000 ms`
 * deadline budget and returns unified telemetry.
 */
export async function runAutonomousMultiSourceLeadScraper(
  supabase,
  {
    referenceDate = new Date(),
    deadlineMs = 38000,
    missingWebsiteBatchSize = 4,
    venueBatchSize = 10,
    venueBackfillBatchSize = 0,
    domainSearchBatchSize = 5,
    bounceRescueBatchSize = 3,
    seriesBatchSize = 5,
    tourRegistryBatchSize = 4,
    socialBatchSize = 10,
    proPublicaBatchSize = 3,
    webDiscoveryBatchSize = 5,
    barNetworkSupplierBatchSize = 4,
    fetchImpl = globalThis.fetch,
    dnsResolver = null,
    dryRun = false,
  } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();
  const safeDeadlineMs = Math.max(10, Math.min(54_000, Number(deadlineMs) || 38_000));
  const deadlineAtMs = Date.now() + safeDeadlineMs;
  const controller = new AbortController();
  let deadlineExceeded = false;
  const deadlineTimer = setTimeout(() => {
    deadlineExceeded = true;
    controller.abort();
  }, safeDeadlineMs);
  deadlineTimer.unref?.();

  const boundedFetchImpl =
    typeof fetchImpl === 'function'
      ? async (input, init = {}) => {
          if (controller.signal.aborted || Date.now() >= deadlineAtMs) {
            deadlineExceeded = true;
            const abortErr = new Error(`scraper_deadline_exceeded_${safeDeadlineMs}ms`);
            abortErr.name = 'AbortError';
            throw abortErr;
          }
          const combinedSignal =
            init?.signal && typeof AbortSignal?.any === 'function'
              ? AbortSignal.any([init.signal, controller.signal])
              : init?.signal || controller.signal;
          return await fetchImpl(input, { ...init, signal: combinedSignal });
        }
      : fetchImpl;
  if (typeof boundedFetchImpl === 'function') {
    boundedFetchImpl.__isRealGlobalFetch =
      fetchImpl === globalThis.fetch || Boolean(fetchImpl?.__isRealGlobalFetch);
  }

  const emptyDomainSearchRes = () => ({
    scanned: 0,
    attempted: 0,
    emailsExtracted: 0,
    rescuedCount: 0,
    queuedCount: 0,
    contactPacketsPreparedCount: 0,
    items: [],
  });

  const emptyBounceRescueRes = () => ({
    scanned: 0,
    attempted: 0,
    rescuedCount: 0,
    queuedCount: 0,
    exhaustedCount: 0,
    items: [],
  });

  try {
    const venueLanePromise = (async () => {
      const missingRes = controller.signal.aborted
        ? { attempted: 0, resolvedCount: 0, items: [], deadlineExceeded: true }
        : await raceWithDeadlineSignal(
            resolveMissingPokerVenueWebsites(supabase, {
              batchSize: missingWebsiteBatchSize,
              fetchImpl: boundedFetchImpl,
              dryRun,
              nowIso,
            }),
            () => ({ attempted: 0, resolvedCount: 0, items: [], deadlineExceeded: true }),
            controller.signal
          ).catch((err) => ({
            attempted: 0,
            resolvedCount: 0,
            items: [],
            error: String(err?.message || 'missing_website_resolver_failed').slice(0, 120),
          }));

      const venuesCrawlRes = controller.signal.aborted
        ? {
            scanned: 0,
            emailsExtracted: 0,
            queuedCount: 0,
            phoneOnlyCapturedCount: 0,
            healedWebsitesCount: 0,
            facebookRescuedCount: 0,
            pdfEmailsExtractedCount: 0,
            items: [],
            deadlineExceeded: true,
          }
        : await raceWithDeadlineSignal(
            crawlUnclaimedPokerVenuesForOutreach(supabase, {
              batchSize: venueBatchSize,
              fetchImpl: boundedFetchImpl,
              dnsResolver,
              dryRun,
              nowIso,
            }),
            () => ({
              scanned: 0,
              emailsExtracted: 0,
              queuedCount: 0,
              phoneOnlyCapturedCount: 0,
              healedWebsitesCount: 0,
              facebookRescuedCount: 0,
              pdfEmailsExtractedCount: 0,
              items: [],
              deadlineExceeded: true,
            }),
            controller.signal
          ).catch((err) => ({
            scanned: 0,
            emailsExtracted: 0,
            queuedCount: 0,
            phoneOnlyCapturedCount: 0,
            healedWebsitesCount: 0,
            facebookRescuedCount: 0,
            pdfEmailsExtractedCount: 0,
            items: [],
            error: String(err?.message || 'venue_crawl_failed').slice(0, 120),
          }));

      return { missingRes, venuesCrawlRes };
    })();

    const venueBackfillPromise =
      !(Number(venueBackfillBatchSize) > 0) || controller.signal.aborted
        ? Promise.resolve({
            ok: true,
            scanned: 0,
            emailsExtracted: 0,
            queuedCount: 0,
            disqualifiedCount: 0,
            cursorStampedCount: 0,
            items: [],
          })
        : raceWithDeadlineSignal(
            backfillUnqueuedPokerVenues(supabase, {
              maxVenues: venueBackfillBatchSize,
              fetchImpl: boundedFetchImpl,
              dnsResolver,
              dryRun,
              nowIso,
            }),
            () => ({
              ok: true,
              scanned: 0,
              emailsExtracted: 0,
              queuedCount: 0,
              disqualifiedCount: 0,
              cursorStampedCount: 0,
              items: [],
              deadlineExceeded: true,
            }),
            controller.signal
          ).catch((err) => ({
            ok: false,
            scanned: 0,
            emailsExtracted: 0,
            queuedCount: 0,
            disqualifiedCount: 0,
            cursorStampedCount: 0,
            items: [],
            error: String(err?.message || 'venue_backfill_failed').slice(0, 120),
          }));

    const [
      venueLane,
      venueBackfillRes,
      domainSearchRes,
      bounceRescueRes,
      seriesRes,
      tourRegistryRes,
      socialRes,
      proPublicaRes,
      webRes,
      barNetworksAndSuppliersRes,
    ] = await Promise.all([
      venueLanePromise,
      venueBackfillPromise,
      !(Number(domainSearchBatchSize) > 0)
        ? Promise.resolve(emptyDomainSearchRes())
        : raceWithDeadlineSignal(
            rescueNoEmailVenuesViaPublicDomainSearch(supabase, {
              batchSize: domainSearchBatchSize,
              fetchImpl: boundedFetchImpl,
              dnsResolver,
              dryRun,
              nowIso,
            }),
            () => ({ ...emptyDomainSearchRes(), deadlineExceeded: true }),
            controller.signal
          ).catch((err) => ({
            ...emptyDomainSearchRes(),
            error: String(err?.message || 'domain_search_rescue_failed').slice(0, 120),
          })),
      !(Number(bounceRescueBatchSize) > 0)
        ? Promise.resolve(emptyBounceRescueRes())
        : raceWithDeadlineSignal(
            rescueBouncedOutreachViaDomainAndSocial(supabase, {
              batchSize: bounceRescueBatchSize,
              fetchImpl: boundedFetchImpl,
              dnsResolver,
              dryRun,
              nowIso,
            }),
            () => ({ ...emptyBounceRescueRes(), deadlineExceeded: true }),
            controller.signal
          ).catch((err) => ({
            ...emptyBounceRescueRes(),
            error: String(err?.message || 'bounce_rescue_failed').slice(0, 120),
          })),
      raceWithDeadlineSignal(
        crawlUpcomingPokerSeriesForOutreach(supabase, {
          batchSize: seriesBatchSize,
          fetchImpl: boundedFetchImpl,
          dnsResolver,
          dryRun,
          nowIso,
        }),
        () => ({
          scanned: 0,
          emailsExtracted: 0,
          queuedCount: 0,
          pdfEmailsExtractedCount: 0,
          items: [],
          deadlineExceeded: true,
        }),
        controller.signal
      ).catch((err) => ({
        scanned: 0,
        emailsExtracted: 0,
        queuedCount: 0,
        pdfEmailsExtractedCount: 0,
        items: [],
        error: String(err?.message || 'series_crawl_failed').slice(0, 120),
      })),
      raceWithDeadlineSignal(
        crawlPokerTourRegistryForOutreach(supabase, {
          batchSize: tourRegistryBatchSize,
          fetchImpl: boundedFetchImpl,
          dnsResolver,
          dryRun,
          nowIso,
        }),
        () => ({ scanned: 0, emailsExtracted: 0, queuedCount: 0, items: [], deadlineExceeded: true }),
        controller.signal
      ).catch((err) => ({
        scanned: 0,
        emailsExtracted: 0,
        queuedCount: 0,
        items: [],
        error: String(err?.message || 'tour_registry_crawl_failed').slice(0, 120),
      })),
      raceWithDeadlineSignal(
        crawlHarvestedLeadsForDirectContacts(supabase, {
          batchSize: socialBatchSize,
          fetchImpl: boundedFetchImpl,
          dnsResolver,
          dryRun,
          nowIso,
        }),
        () => ({
          scanned: 0,
          emailsExtracted: 0,
          queuedCount: 0,
          fastSkippedCount: 0,
          items: [],
          deadlineExceeded: true,
        }),
        controller.signal
      ).catch((err) => ({
        scanned: 0,
        emailsExtracted: 0,
        queuedCount: 0,
        fastSkippedCount: 0,
        items: [],
        error: String(err?.message || 'social_crawl_failed').slice(0, 120),
      })),
      raceWithDeadlineSignal(
        discoverProPublicaCharityPokerOrganizers(supabase, {
          batchSize: proPublicaBatchSize,
          referenceDate: refDate,
          fetchImpl: boundedFetchImpl,
          dnsResolver,
          dryRun,
          nowIso,
        }),
        () => ({
          metro: null,
          lodgeTerm: null,
          orgsMatched: 0,
          sitesCrawled: 0,
          emailsExtracted: 0,
          queuedCount: 0,
          items: [],
          deadlineExceeded: true,
        }),
        controller.signal
      ).catch((err) => ({
        metro: null,
        lodgeTerm: null,
        orgsMatched: 0,
        sitesCrawled: 0,
        emailsExtracted: 0,
        queuedCount: 0,
        items: [],
        error: String(err?.message || 'propublica_discovery_failed').slice(0, 120),
      })),
      raceWithDeadlineSignal(
        discoverDirectWebOrganizerWebsites(supabase, {
          referenceDate: refDate,
          maxSitesToCrawl: webDiscoveryBatchSize,
          fetchImpl: boundedFetchImpl,
          dnsResolver,
          dryRun,
        }),
        () => ({
          queriesRun: 0,
          sitesCrawled: 0,
          emailsExtracted: 0,
          queuedCount: 0,
          items: [],
          deadlineExceeded: true,
        }),
        controller.signal
      ).catch((err) => ({
        queriesRun: 0,
        sitesCrawled: 0,
        emailsExtracted: 0,
        queuedCount: 0,
        items: [],
        error: String(err?.message || 'web_discovery_failed').slice(0, 120),
      })),
      raceWithDeadlineSignal(
        discoverBarLeagueNetworksAndCharitableSuppliers(supabase, {
          referenceDate: refDate,
          maxSitesToCrawl: barNetworkSupplierBatchSize,
          fetchImpl: boundedFetchImpl,
          dnsResolver,
          dryRun,
          nowIso,
        }),
        () => ({
          queriesRun: 0,
          sitesCrawled: 0,
          emailsExtracted: 0,
          queuedCount: 0,
          items: [],
          deadlineExceeded: true,
        }),
        controller.signal
      ).catch((err) => ({
        queriesRun: 0,
        sitesCrawled: 0,
        emailsExtracted: 0,
        queuedCount: 0,
        items: [],
        error: String(err?.message || 'bar_network_supplier_discovery_failed').slice(0, 120),
      })),
    ]);

    const { missingRes, venuesCrawlRes } = venueLane;

    return {
      ok: true,
      dryRun: Boolean(dryRun),
      recordedAt: nowIso,
      extractorVersion: CURRENT_OUTREACH_EXTRACTOR_VERSION,
      deadlineMs: safeDeadlineMs,
      deadlineExceeded: Boolean(deadlineExceeded || controller.signal.aborted),
      missingWebsitesResolved: Number(missingRes.resolvedCount || 0),
      healedWebsitesCount: Number(venuesCrawlRes.healedWebsitesCount || 0),
      facebookRescuedCount: Number(venuesCrawlRes.facebookRescuedCount || 0),
      domainSearchRescuedCount: Number(domainSearchRes.emailsExtracted || 0),
      bounceRescuedCount: Number(bounceRescueRes.rescuedCount || 0),
      contactPacketsPreparedCount: Number(domainSearchRes.contactPacketsPreparedCount || 0),
      pdfEmailsExtractedCount:
        Number(venuesCrawlRes.pdfEmailsExtractedCount || 0) +
        Number(seriesRes.pdfEmailsExtractedCount || 0),
      totalScanned:
        Number(venuesCrawlRes.scanned || 0) +
        Number(venueBackfillRes.scanned || 0) +
        Number(domainSearchRes.scanned || 0) +
        Number(bounceRescueRes.scanned || 0) +
        Number(seriesRes.scanned || 0) +
        Number(tourRegistryRes.scanned || 0) +
        Number(socialRes.scanned || 0) +
        Number(proPublicaRes.sitesCrawled || 0) +
        Number(webRes.sitesCrawled || 0) +
        Number(barNetworksAndSuppliersRes.sitesCrawled || 0),
      totalEmailsExtracted:
        Number(venuesCrawlRes.emailsExtracted || 0) +
        Number(venueBackfillRes.emailsExtracted || 0) +
        Number(domainSearchRes.emailsExtracted || 0) +
        Number(bounceRescueRes.rescuedCount || 0) +
        Number(seriesRes.emailsExtracted || 0) +
        Number(tourRegistryRes.emailsExtracted || 0) +
        Number(socialRes.emailsExtracted || 0) +
        Number(proPublicaRes.emailsExtracted || 0) +
        Number(webRes.emailsExtracted || 0) +
        Number(barNetworksAndSuppliersRes.emailsExtracted || 0),
      totalQueuedForOutreach:
        Number(venuesCrawlRes.queuedCount || 0) +
        Number(venueBackfillRes.queuedCount || 0) +
        Number(domainSearchRes.queuedCount || 0) +
        Number(bounceRescueRes.queuedCount || 0) +
        Number(seriesRes.queuedCount || 0) +
        Number(tourRegistryRes.queuedCount || 0) +
        Number(socialRes.queuedCount || 0) +
        Number(proPublicaRes.queuedCount || 0) +
        Number(webRes.queuedCount || 0) +
        Number(barNetworksAndSuppliersRes.queuedCount || 0),
      missingWebsites: missingRes,
      venues: venuesCrawlRes,
      venueBackfill: venueBackfillRes,
      domainSearch: domainSearchRes,
      bounceRescue: bounceRescueRes,
      series: seriesRes,
      tourRegistry: tourRegistryRes,
      harvestedLeads: socialRes,
      proPublica: proPublicaRes,
      directWeb: webRes,
      barNetworksAndSuppliers: barNetworksAndSuppliersRes,
    };
  } finally {
    clearTimeout(deadlineTimer);
  }
}

export const runAutonomousLeadScraper = runAutonomousMultiSourceLeadScraper;

export async function runMicroBatchLeadScraper(supabase, options = {}) {
  return await runAutonomousMultiSourceLeadScraper(supabase, {
    deadlineMs: 18000,
    missingWebsiteBatchSize: 3,
    venueBatchSize: 6,
    domainSearchBatchSize: 4,
    bounceRescueBatchSize: 3,
    seriesBatchSize: 4,
    tourRegistryBatchSize: 3,
    socialBatchSize: 5,
    proPublicaBatchSize: 2,
    webDiscoveryBatchSize: 3,
    barNetworkSupplierBatchSize: 2,
    ...options,
  });
}
