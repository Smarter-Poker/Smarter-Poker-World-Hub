/**
 * GET / POST / PATCH /api/admin/growth-leads
 * ============================================================================
 * Multi-Vertical Social Intent & Inbound Growth Lead CRM Admin API (Phase 2)
 *
 * Separate from `/api/admin/leads` (which serves paid Meta Lead Ads CRM).
 * Protected by `withAdminSecondFactor` + constant-time `ADMIN_ROUTE_SECRET`
 * or verified `profiles.is_admin = true` Bearer JWT.
 *
 * - GET:
 *    * `?export=lookalike_csv&vertical=...`: returns `text/csv` with SHA-256
 *      hashed (`email_sha256,phone_sha256,city_sha256,state_sha256,vertical,role_type,step_completed`)
 *      rows for 1% Lookalike audience seeding with zero plaintext PII leakage.
 *    * Default JSON: returns scored `growth_social_leads`, 60-day anniversary
 *      renewal queue, `growth_venue_demand`, `webhookHealth` (booleans only),
 *      `cohortTelemetry` (including viral K-factor & converted user counts),
 *      `orphanedVenues` (unclaimed/stale `poker_venues` joined with `growth_venue_demand`
 *      ranked by `player_request_count`), and platform/vertical win-rate rollups.
 * - POST: batch ingests leads from `/poker-lead-finder` CLI or Admin UI
 *   (EN/ES/PT + Google Play/App Store/Social), enforcing verbatim quote checks.
 * - PATCH: updates lead status, admin notes, or adds a 1-click DNC suppression.
 */

import crypto from 'node:crypto';
import {
  verifyAdminSecondFactor,
  withAdminSecondFactor,
} from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { resendApiKey } from '../../../src/lib/email/resendAccount.mjs';
import {
  ALLOWED_LANGUAGES,
  ALLOWED_LEAD_STATUSES,
  ALLOWED_PLATFORMS,
  ALLOWED_SOCIAL_SOURCE_KINDS,
  ALLOWED_VERTICALS,
  VERTICAL_CONFIG,
  buildGovernanceSafeSocialDraft,
  buildPersonalizedStartAssetPath,
  detectEventMonthAndAnniversary,
  detectSocialLeadUrgency,
  draftLeadMessages,
  extractGeoFromPokerText,
  generateRefCode,
  isAgilePlanningPokerNoise,
  isAutonomousScraperCapturedRow,
  isNonPokerHarvestNoise,
  isSyntheticOrInternalLeadContact,
  matchCommentKeyword,
  normalizeGrowthLang,
  normalizeHandle,
  normalizePhoneE164,
  projectCapturedLeadRow,
  projectSocialLeadRow,
  sanitizeHttpUrl,
  scoreSocialLead,
  serializeSocialLeadMeta,
  toDbGrowthVertical,
  toDbSocialPlatform,
  toDbSocialSourceKind,
  verifyVerbatimQuotes,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { OWNER_USER_ID } from '../../../src/lib/acquisition/ownerNewUserAlert.mjs';
import {
  buildScrapedEmailDomEvidence,
  isAttributableOutreachEmail,
  isEligibleScrapedOutreachEmail,
} from '../../../src/lib/growth/autonomousLeadScraper.server.mjs';
import { loadCommanderDemoReport } from '../../../src/lib/growth/commanderDemoRequest.server.mjs';
import {
  buildClosedLoopRoiLeaderboard,
  computeClosedLoopMrrAttribution,
  computeOutreachTouchFingerprintsForRow,
  computeWhaleSlaEscalations,
  loadUnifiedFirstPartyB2BPipeline,
  promoteVerifiedPublicEventsFromSocialLeads,
  runAutonomousLeadOutreachAndFollowups,
  runAutonomousMultiSourceLeadScraper,
  runHourlyPublicLeadHarvesterAndDigest,
  runMorningGrowthOutreachPlaybook,
  sendDirectGrowthLeadFollowup,
  synthesizeFirstPartyB2BOpportunities,
} from '../../../src/lib/growth/growthEventLifecycle.server.mjs';

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god', 'owner']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOST_ROLES = new Set([
  'host',
  'club_manager',
  'charity_organizer',
  'vendor_operator',
  'campus_organizer',
  'bar_league_host',
  'bar_league_director',
  'bar_owner',
  'creator_partner',
]);

const REEL_KEYWORD_MATRIX_SPECS = Object.freeze([
  { id: 'reel_01', keyword: 'CLOCK', vertical: 'home_games', route: '/start/home-game' },
  { id: 'reel_02', keyword: 'CHARITY', vertical: 'charities', route: '/start/charity-poker' },
  { id: 'reel_03', keyword: 'BAR', vertical: 'bar_leagues', route: '/start/bar-league' },
  { id: 'reel_04', keyword: 'CLUB', vertical: 'poker_clubs', route: '/start/poker-club' },
  { id: 'reel_05', keyword: 'PLAY', vertical: 'online_players', route: '/start/play-online' },
  { id: 'reel_06', keyword: 'CREATOR', vertical: 'creators', route: '/start/creator' },
  { id: 'reel_07', keyword: 'PARTNER', vertical: 'casino_vendors', route: '/start/casino-vendor' },
  { id: 'reel_08', keyword: 'CAMPUS', vertical: 'college_corporate', route: '/start/campus-league' },
]);

const MARKET_VENUES_CACHE_TTL_MS = 60 * 1000;
const marketVenuesCacheByClient = new WeakMap();

async function loadGroupedMarketVenuesIndex(adm) {
  const cached = marketVenuesCacheByClient.get(adm);
  const nowMs = Date.now();
  if (cached && nowMs - cached.cachedAt < MARKET_VENUES_CACHE_TTL_MS) {
    return cached.index;
  }

  let rows = [];
  try {
    const { data, error } = await adm
      .from('poker_venues')
      .select('city, state')
      .limit(1500);
    if (!error && Array.isArray(data)) {
      rows = data;
    }
  } catch {
    rows = [];
  }

  const byState = new Map();
  const byCityState = new Map();
  const byCity = new Map();

  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const rawCity = String(r.city || '').trim();
    const rawState = String(r.state || '').trim().toUpperCase();
    const cityLower = rawCity.toLowerCase();

    if (rawState) {
      byState.set(rawState, (byState.get(rawState) || 0) + 1);
    }
    if (cityLower) {
      byCity.set(cityLower, (byCity.get(cityLower) || 0) + 1);
    }
    if (cityLower && rawState) {
      const csKey = `${cityLower}|${rawState}`;
      byCityState.set(csKey, (byCityState.get(csKey) || 0) + 1);
    }
  }

  const index = { byState, byCityState, byCity, totalVenues: rows.length };
  if (rows.length > 0) {
    marketVenuesCacheByClient.set(adm, { cachedAt: nowMs, index });
  }
  return index;
}

function enrichRowWithLocalMarketProof(row, marketIndex) {
  if (!row || typeof row !== 'object') return row;
  const cleanCity = String(row.city || '').trim();
  const cleanState = String(row.state || '').trim().toUpperCase();
  const cityLower = cleanCity.toLowerCase();

  let localMarketVenuesCount = 0;
  let localMarketProof = null;

  if (cityLower && cleanState) {
    const exactCityState = marketIndex.byCityState.get(`${cityLower}|${cleanState}`) || 0;
    const stateTotal = marketIndex.byState.get(cleanState) || 0;
    if (exactCityState > 0) {
      localMarketVenuesCount = exactCityState;
      localMarketProof = `${exactCityState} Listed Poker Venue${exactCityState === 1 ? '' : 's'} In ${cleanCity}, ${cleanState}`;
    } else if (stateTotal > 0) {
      localMarketVenuesCount = stateTotal;
      localMarketProof = `${stateTotal} Listed Poker Venue${stateTotal === 1 ? '' : 's'} Across ${cleanState}`;
    }
  } else if (cleanState) {
    const stateTotal = marketIndex.byState.get(cleanState) || 0;
    localMarketVenuesCount = stateTotal;
    if (stateTotal > 0) {
      localMarketProof = `${stateTotal} Listed Poker Venue${stateTotal === 1 ? '' : 's'} Across ${cleanState}`;
    }
  } else if (cityLower) {
    const cityTotal = marketIndex.byCity.get(cityLower) || 0;
    localMarketVenuesCount = cityTotal;
    if (cityTotal > 0) {
      localMarketProof = `${cityTotal} Listed Poker Venue${cityTotal === 1 ? '' : 's'} In ${cleanCity}`;
    }
  }

  return {
    ...row,
    localMarketVenuesCount,
    localMarketProof,
  };
}

const GROWTH_CRON_JOB_NAMES = Object.freeze([
  'growth-lead-harvester',
  'growth-event-reminders',
  'growth-morning-playbook',
  'growth-lead-ingest',
  'jaqk-demo-heartbeat',
  'live-reminders',
  'growth-watchdog',
]);

export const ALLOWED_EXPORT_SEGMENTS = new Set([
  'all',
  'auto_outreach',
  'poker_clubs',
  'charities',
  'home_games',
  'online_players',
  'phone_only_dialer',
  'trapped_fb_form',
]);

export function mapDeliverabilityCircuitStatusLabel(rawState) {
  const s = String(rawState || 'healthy').trim().toLowerCase();
  if (s === 'half_open' || s === 'half-open' || s === 'probe') return 'Half-Open Probe';
  if (s === 'elevated' || s === 'throttled') return 'Throttled';
  if (s === 'tripped' || s === 'cooldown' || s === 'paused' || s === '24h_cooldown') {
    return '24h Cooldown';
  }
  return 'Healthy';
}

export function splitMultiChannelNoEmailBuckets(multiChannelItems = [], autoOutreachItems = []) {
  const phoneOnly = [];
  const trappedFbForm = [];
  const seenTrappedKeys = new Set();

  for (const room of Array.isArray(multiChannelItems) ? multiChannelItems : []) {
    if (!room || typeof room !== 'object') continue;
    const hasPhone = Boolean(String(room.phone || '').trim());
    const hasFbOrForm = Boolean(
      String(room.contactFormUrl || '').trim() ||
        String(room.facebookUrl || '').trim() ||
        String(room.instagramUrl || '').trim()
    );
    if (hasPhone) {
      phoneOnly.push(room);
    }
    if (hasFbOrForm) {
      const k = `venue:${room.id}`;
      seenTrappedKeys.add(k);
      trappedFbForm.push(room);
    }
  }

  for (const qItem of Array.isArray(autoOutreachItems) ? autoOutreachItems : []) {
    if (!qItem || typeof qItem !== 'object') continue;
    const hasEmail = Boolean(String(qItem.prospect_email || '').trim());
    const isFbSource = String(qItem.source_type || '').toLowerCase() === 'facebook_page_rescue';
    if (hasEmail && !isFbSource) continue;
    const meta = qItem.metadata && typeof qItem.metadata === 'object' ? qItem.metadata : {};
    const contactFormUrl = String(meta.contactFormUrl || meta.contact_form_url || '').trim() || null;
    const facebookUrl = String(meta.facebookUrl || meta.facebook_url || qItem.source_url || '').trim() || null;
    if (!contactFormUrl && !facebookUrl && !isFbSource) continue;
    const k = qItem.venue_id ? `venue:${qItem.venue_id}` : `queue:${qItem.id}`;
    if (seenTrappedKeys.has(k)) continue;
    seenTrappedKeys.add(k);
    trappedFbForm.push({
      id: qItem.venue_id || qItem.id,
      name: qItem.organization_name || qItem.prospect_name || 'Poker Room',
      city: qItem.city || null,
      state: qItem.state || null,
      venueType: qItem.vertical || 'poker_clubs',
      pokerTables: Number(meta.pokerTables || meta.tables || 0) || null,
      phone: qItem.prospect_phone || null,
      website: qItem.website_url || null,
      contactFormUrl,
      facebookUrl,
      instagramUrl: null,
      demoLink: qItem.demo_url || qItem.prebuilt_asset_url || null,
    });
  }

  return {
    phoneOnlyRooms: { totalCount: phoneOnly.length, items: phoneOnly },
    trappedFbFormVenues: { totalCount: trappedFbForm.length, items: trappedFbForm },
  };
}

const PHASE15_AUTO_OUTREACH_SELECT =
  'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, source_url, website_url, venue_id, series_id, captured_lead_id, city, state, prebuilt_asset_url, demo_url, outreach_status, touch_count, touch1_sent_at, touch2_sent_at, touch3_sent_at, next_touch_after, first_clicked_at, last_clicked_at, click_count, human_click_count, scanner_prefetch_count, demo_launched_at, demo_surfaces_explored, demo_followup_sent_at, custom_mirror_requested_at, trial_provisioned_at, provisioned_venue_id, concierge_auto_replied_at, subject_variant, prospect_timezone, referred_email, reply_intent, smart_reply_draft, replied_at, last_error, alternate_emails, fallback_attempted, mx_verified_at, recipient_domain, metadata, created_at, updated_at';

const PHASE14_AUTO_OUTREACH_SELECT =
  'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, source_url, website_url, venue_id, series_id, captured_lead_id, city, state, prebuilt_asset_url, demo_url, outreach_status, touch_count, touch1_sent_at, touch2_sent_at, next_touch_after, first_clicked_at, last_clicked_at, click_count, human_click_count, scanner_prefetch_count, demo_launched_at, demo_surfaces_explored, demo_followup_sent_at, custom_mirror_requested_at, prospect_timezone, referred_email, reply_intent, smart_reply_draft, replied_at, last_error, alternate_emails, fallback_attempted, mx_verified_at, recipient_domain, metadata, created_at, updated_at';

const PHASE13_AUTO_OUTREACH_SELECT =
  'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, source_url, website_url, venue_id, series_id, captured_lead_id, city, state, prebuilt_asset_url, demo_url, outreach_status, touch_count, touch1_sent_at, touch2_sent_at, next_touch_after, first_clicked_at, last_clicked_at, click_count, human_click_count, scanner_prefetch_count, demo_launched_at, demo_surfaces_explored, replied_at, last_error, alternate_emails, fallback_attempted, mx_verified_at, recipient_domain, metadata, created_at, updated_at';

const PHASE12_AUTO_OUTREACH_SELECT =
  'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, source_url, website_url, venue_id, captured_lead_id, city, state, prebuilt_asset_url, demo_url, outreach_status, touch_count, touch1_sent_at, touch2_sent_at, next_touch_after, first_clicked_at, last_clicked_at, click_count, replied_at, last_error, metadata, created_at, updated_at';

async function resolveOwnerProtectedEmails(adm) {
  const emails = new Set();
  const envEmail = String(process.env.OWNER_ALERT_EMAIL || '').trim().toLowerCase();
  if (envEmail && envEmail.includes('@')) emails.add(envEmail);

  if (adm && typeof adm.from === 'function') {
    try {
      const { data: prof, error: profErr } = await adm
        .from('profiles')
        .select('id, email')
        .eq('id', OWNER_USER_ID)
        .maybeSingle();
      if (!profErr && prof && typeof prof.email === 'string' && prof.email.trim()) {
        emails.add(prof.email.trim().toLowerCase());
      }
    } catch {
      /* fail-soft owner profile lookup */
    }
  }

  if (typeof adm?.auth?.admin?.getUserById === 'function') {
    try {
      const authRes = await adm.auth.admin.getUserById(OWNER_USER_ID);
      const authUser = authRes?.data?.user || authRes?.user || null;
      if (typeof authUser?.email === 'string' && authUser.email.trim()) {
        emails.add(authUser.email.trim().toLowerCase());
      }
    } catch {
      /* fail-soft auth admin lookup */
    }
  }

  return emails;
}

function extractMultiChannelSocialUrls(rawSocial) {
  let parsed = rawSocial;
  if (typeof parsed === 'string' && parsed.trim()) {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      const single = sanitizeHttpUrl(parsed.trim(), 500);
      parsed = single ? [single] : null;
    }
  }
  const candidates = [];
  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      if (typeof entry === 'string' && entry.trim()) candidates.push(entry.trim());
      else if (entry && typeof entry === 'object') {
        for (const v of Object.values(entry)) {
          if (typeof v === 'string' && v.trim()) candidates.push(v.trim());
        }
      }
    }
  } else if (parsed && typeof parsed === 'object') {
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v !== 'string' || !v.trim()) continue;
      const trimmed = v.trim();
      if (/^https?:\/\//i.test(trimmed)) {
        candidates.push(trimmed);
      } else if (/facebook|fb/i.test(k)) {
        candidates.push(`https://www.facebook.com/${trimmed.replace(/^@/, '')}`);
      } else if (/instagram|ig/i.test(k)) {
        candidates.push(`https://www.instagram.com/${trimmed.replace(/^@/, '')}`);
      }
    }
  }

  let facebookUrl = null;
  let instagramUrl = null;
  let hasAnySocial = false;
  for (const raw of candidates) {
    const clean = sanitizeHttpUrl(raw, 500);
    if (!clean) continue;
    hasAnySocial = true;
    if (!facebookUrl && /(?:^|\/\/|\.)(?:facebook|fb)\.com\//i.test(clean)) {
      facebookUrl = clean;
    } else if (!instagramUrl && /(?:^|\/\/|\.)instagram\.com\//i.test(clean)) {
      instagramUrl = clean;
    }
  }
  return { facebookUrl, instagramUrl, hasAnySocial };
}

function multiChannelVenueTypePriority(rawType) {
  const norm = String(rawType || '').trim().toLowerCase();
  if (norm === 'poker_club' || norm === 'card_room' || norm === 'social_club') return 1;
  if (norm === 'charity') return 2;
  if (norm === 'casino') return 3;
  return 4;
}

export async function loadMultiChannelNoEmailVenues(adm) {
  if (!adm || typeof adm.from !== 'function') {
    return { totalCount: 0, items: [] };
  }
  try {
    const { data: rows, error } = await adm
      .from('poker_venues')
      .select(
        'id, name, city, state, venue_type, poker_tables, email, phone, website, contact_form_url, social_links, is_active, is_suppressed, is_claimed, claimed_by, commander_enabled'
      )
      .eq('is_active', true)
      .eq('is_suppressed', false)
      .is('claimed_by', null)
      .neq('id', 1996)
      .limit(1500);

    if (error || !Array.isArray(rows)) {
      return { totalCount: 0, items: [] };
    }

    const qualified = [];
    for (const v of rows) {
      if (!v || typeof v !== 'object') continue;
      if (v.is_active === false || v.is_suppressed === true) continue;
      if (v.claimed_by || v.is_claimed === true || v.commander_enabled === true) continue;
      const rawName = String(v.name || '').trim();
      if (!rawName || /^zz\s+internal\s+qa/i.test(rawName)) continue;
      if (String(v.email || '').trim()) continue;

      const phone = String(v.phone || '').trim() || null;
      const rawWebsite = String(v.website || '').trim();
      const website = rawWebsite
        ? sanitizeHttpUrl(/^https?:\/\//i.test(rawWebsite) ? rawWebsite : `https://${rawWebsite}`, 500)
        : null;
      const contactFormUrl = v.contact_form_url
        ? sanitizeHttpUrl(String(v.contact_form_url).trim(), 500)
        : null;
      const { facebookUrl, instagramUrl, hasAnySocial } = extractMultiChannelSocialUrls(
        v.social_links
      );

      if (!phone && !contactFormUrl && !hasAnySocial) continue;

      const city = String(v.city || '').trim() || null;
      const state = String(v.state || '').trim().toUpperCase() || null;
      const venueType = String(v.venue_type || 'poker_club').trim() || 'poker_club';
      const tablesNum = Number(v.poker_tables);
      const pokerTables = Number.isFinite(tablesNum) && tablesNum > 0 ? Math.round(tablesNum) : null;

      const demoParams = new URLSearchParams();
      demoParams.set('org', rawName);
      if (city) demoParams.set('city', city);
      if (state) demoParams.set('state', state);
      if (pokerTables) demoParams.set('tables', String(pokerTables));
      const demoLink = `https://smarter.poker/commander/demo?${demoParams.toString()}`;
      const locLabel = [city, state].filter(Boolean).join(', ');
      const pitchCopy = `Hi ${rawName} Team${locLabel ? ` (${locLabel})` : ''} - we set up a 24/7 live interactive Club Commander floor, waitlist & TV tournament clock preview tailored for your${pokerTables ? ` ${pokerTables}-table` : ''} room (zero login required): ${demoLink}`;

      qualified.push({
        id: v.id,
        name: rawName,
        city,
        state,
        venueType,
        pokerTables,
        phone,
        website,
        contactFormUrl,
        facebookUrl,
        instagramUrl,
        demoLink,
        pitchCopy,
      });
    }

    qualified.sort((a, b) => {
      const prioDiff =
        multiChannelVenueTypePriority(a.venueType) - multiChannelVenueTypePriority(b.venueType);
      if (prioDiff !== 0) return prioDiff;
      const tablesDiff = (b.pokerTables || 0) - (a.pokerTables || 0);
      if (tablesDiff !== 0) return tablesDiff;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });

    return {
      totalCount: qualified.length,
      items: qualified.slice(0, 60),
      allItems: qualified,
    };
  } catch {
    return { totalCount: 0, items: [], allItems: [] };
  }
}

const ROLLUP_EXCLUDED_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'comcast.net',
  'att.net',
  'sbcglobal.net',
  'verizon.net',
  'facebook.com',
  'fb.com',
  'instagram.com',
  'pokeratlas.com',
  'hendonmob.com',
  'cardplayer.com',
  'pokernews.com',
  'yelp.com',
  'tripadvisor.com',
  'eventbrite.com',
  'meetup.com',
  'smarter.poker',
]);

function extractRollupRegistrableDomain(rawUrlOrEmail) {
  const raw = String(rawUrlOrEmail || '').trim().toLowerCase();
  if (!raw) return null;
  let host = '';
  if (raw.includes('@') && !/^https?:\/\//.test(raw)) {
    host = raw.split('@')[1] || '';
  } else {
    try {
      const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      host = u.hostname.toLowerCase();
    } catch {
      host = '';
    }
  }
  host = host.replace(/^www\./, '').replace(/\.+$/, '');
  if (!host || !host.includes('.')) return null;
  const parts = host.split('.').filter(Boolean);
  let root = host;
  if (parts.length > 2) {
    const secondLast = parts[parts.length - 2];
    if (
      ['co', 'com', 'org', 'net', 'edu', 'gov'].includes(secondLast) &&
      parts[parts.length - 1].length === 2
    ) {
      root = parts.slice(-3).join('.');
    } else {
      root = parts.slice(-2).join('.');
    }
  }
  if (!root || ROLLUP_EXCLUDED_DOMAINS.has(root)) return null;
  for (const blocked of ROLLUP_EXCLUDED_DOMAINS) {
    if (root.endsWith(`.${blocked}`)) return null;
  }
  return root;
}

/**
 * Multi-Venue Operator Rollups (`buildMultiVenueOperatorRollups`):
 * Clusters distinct venues (`venueCount >= 2`) across `growth_auto_outreach_queue`
 * and `poker_venues` by shared non-freemail registrable domain or normalized `phone_e164`.
 */
export function buildMultiVenueOperatorRollups({ queueRows = [], venueRows = [] } = {}) {
  const distinctVenues = new Map();

  const upsertDistinctVenue = ({
    venueId = null,
    name = '',
    city = '',
    state = '',
    email = '',
    phone = '',
    website = '',
  }) => {
    const cleanName = String(name || '').trim();
    if (!cleanName || /^zz\s+internal\s+qa/i.test(cleanName)) return;
    const cleanCity = String(city || '').trim() || null;
    const cleanState = String(state || '').trim().toUpperCase() || null;
    const cleanEmail =
      typeof email === 'string' && email.trim().includes('@') ? email.trim().toLowerCase() : null;
    const cleanPhone = phone ? normalizePhoneE164(phone) : null;
    const domainFromWeb = extractRollupRegistrableDomain(website);
    const domainFromEmail = cleanEmail ? extractRollupRegistrableDomain(cleanEmail) : null;
    const domain = domainFromWeb || domainFromEmail || null;

    if (!domain && !cleanPhone) return;

    const vidNum = Number(venueId);
    const dedupeKey =
      Number.isFinite(vidNum) && vidNum > 0
        ? `vid:${vidNum}`
        : `org:${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '')}|${(cleanCity || '').toLowerCase()}|${cleanState || ''}`;

    const prev = distinctVenues.get(dedupeKey);
    if (!prev) {
      distinctVenues.set(dedupeKey, {
        dedupeKey,
        name: cleanName,
        city: cleanCity,
        state: cleanState,
        email: cleanEmail,
        phone: cleanPhone,
        domain,
      });
    } else {
      if (!prev.email && cleanEmail) prev.email = cleanEmail;
      if (!prev.phone && cleanPhone) prev.phone = cleanPhone;
      if (!prev.domain && domain) prev.domain = domain;
      if (!prev.city && cleanCity) prev.city = cleanCity;
      if (!prev.state && cleanState) prev.state = cleanState;
    }
  };

  for (const v of Array.isArray(venueRows) ? venueRows : []) {
    if (!v || typeof v !== 'object') continue;
    if (v.is_active === false || v.is_suppressed === true) continue;
    upsertDistinctVenue({
      venueId: v.id,
      name: v.name,
      city: v.city,
      state: v.state,
      email: v.email,
      phone: v.phone,
      website: v.website,
    });
  }

  for (const q of Array.isArray(queueRows) ? queueRows : []) {
    if (!q || typeof q !== 'object') continue;
    upsertDistinctVenue({
      venueId: q.venue_id,
      name: q.organization_name || q.prospect_name,
      city: q.city,
      state: q.state,
      email: q.prospect_email,
      phone: q.prospect_phone,
      website: q.website_url || q.source_url,
    });
  }

  const domainGroups = new Map();
  const phoneGroups = new Map();

  for (const rec of distinctVenues.values()) {
    if (rec.domain) {
      const gk = `domain:${rec.domain}`;
      if (!domainGroups.has(gk)) domainGroups.set(gk, []);
      domainGroups.get(gk).push(rec);
    }
    if (rec.phone) {
      const pk = `phone:${rec.phone}`;
      if (!phoneGroups.has(pk)) phoneGroups.set(pk, []);
      phoneGroups.get(pk).push(rec);
    }
  }

  const seenClusterSignatures = new Set();
  const rollups = [];

  const collectClusters = (groupMap) => {
    for (const [groupKey, members] of groupMap.entries()) {
      if (members.length < 2) continue;
      const sig = members
        .map((m) => m.dedupeKey)
        .sort()
        .join('||');
      if (seenClusterSignatures.has(sig)) continue;
      seenClusterSignatures.add(sig);

      const organizationNames = [...new Set(members.map((m) => m.name).filter(Boolean))];
      const cities = [...new Set(members.map((m) => m.city).filter(Boolean))];
      const states = [...new Set(members.map((m) => m.state).filter(Boolean))];
      const primaryEmail =
        members.map((m) => m.email).find((e) => e && extractRollupRegistrableDomain(e)) ||
        members.map((m) => m.email).find(Boolean) ||
        null;
      const primaryPhone = members.map((m) => m.phone).find(Boolean) || null;
      const brandLabel = organizationNames[0] || 'Multi-Room Group';
      const locSummary =
        cities.length > 0 ? cities.slice(0, 4).join(', ') : states.join(', ') || 'your markets';

      const suggestedSwitchPitch = `Managing ${members.length} rooms across ${locSummary} under ${brandLabel} on Club Commander consolidates every floor waitlist, Smart TV tournament clock, and player roster into one flat-rate multi-venue dashboard with our 4-Hour LAN Offline Continuity Relay and zero per-table fees.`;

      rollups.push({
        groupKey,
        venueCount: members.length,
        organizationNames,
        cities,
        states,
        primaryEmail,
        primaryPhone,
        suggestedSwitchPitch,
      });
    }
  };

  collectClusters(domainGroups);
  collectClusters(phoneGroups);

  rollups.sort((a, b) => b.venueCount - a.venueCount || a.groupKey.localeCompare(b.groupKey));
  return rollups.slice(0, 50);
}

/**
 * Non-Email Venue Playbooks (`buildNonEmailVenuePlaybooks`):
 * Partitions every actionable unclaimed non-email `poker_venues` row into
 * `phoneOnly`, `facebookOnly`, or `contactFormOnly` so zero non-email rooms sit stranded.
 */
export function buildNonEmailVenuePlaybooks(noEmailVenues = []) {
  const phoneOnlyList = [];
  const facebookOnlyList = [];
  const contactFormOnlyList = [];

  for (const room of Array.isArray(noEmailVenues) ? noEmailVenues : []) {
    if (!room || typeof room !== 'object') continue;
    const phone = String(room.phone || '').trim();
    const contactFormUrl = String(room.contactFormUrl || room.contact_form_url || '').trim();
    const facebookUrl = String(
      room.facebookUrl || room.instagramUrl || room.facebook_url || ''
    ).trim();

    if (!phone && !contactFormUrl && !facebookUrl) continue;

    const cleanName = String(room.name || 'Poker Room').trim();
    const loc = [room.city, room.state].filter(Boolean).join(', ');
    const demoUrl =
      room.demoLink ||
      `https://smarter.poker/commander/demo?org=${encodeURIComponent(cleanName)}`;

    if (contactFormUrl) {
      contactFormOnlyList.push({
        ...room,
        playbookChannel: 'website_contact_form',
        playbookScript: `Hi ${cleanName} Floor Team${loc ? ` (${loc})` : ''} - we configured a zero-login 24/7 Club Commander live waitlist & Smart TV tournament clock preview for ${cleanName}: ${demoUrl} - happy to unlock your verified room listing whenever helpful.`,
      });
    } else if (facebookUrl && !phone) {
      facebookOnlyList.push({
        ...room,
        playbookChannel: 'facebook_page_dm',
        playbookScript: `Hi ${cleanName} Team${loc ? ` (${loc})` : ''} - local poker players check Smarter.Poker for live room schedules and waitlists. Here is a zero-login live floor & Smart TV blind clock preview tailored for ${cleanName}: ${demoUrl}`,
      });
    } else {
      phoneOnlyList.push({
        ...room,
        playbookChannel: 'phone_dialer',
        playbookScript: `Ask for the Poker Room Manager or Floor Brush at ${cleanName}${loc ? ` (${loc})` : ''}: offer to text or unlock their verified Smarter.Poker live waitlist & Smart TV blind clock preview (${demoUrl}).`,
      });
    }
  }

  return {
    totalNonEmailVenues:
      phoneOnlyList.length + facebookOnlyList.length + contactFormOnlyList.length,
    counts: {
      phoneOnly: phoneOnlyList.length,
      facebookOnly: facebookOnlyList.length,
      contactFormOnly: contactFormOnlyList.length,
    },
    phoneOnly: {
      count: phoneOnlyList.length,
      totalCount: phoneOnlyList.length,
      items: phoneOnlyList.slice(0, 40),
    },
    facebookOnly: {
      count: facebookOnlyList.length,
      totalCount: facebookOnlyList.length,
      items: facebookOnlyList.slice(0, 40),
    },
    contactFormOnly: {
      count: contactFormOnlyList.length,
      totalCount: contactFormOnlyList.length,
      items: contactFormOnlyList.slice(0, 40),
    },
  };
}

async function loadAutonomousOutreachPipelineSummary(adm, { verticalFilter = '' } = {}) {
  const enabled = process.env.GROWTH_AUTO_OUTREACH_DISABLED !== '1';
  const emptyMultiChannelRooms = { totalCount: 0, items: [] };
  const emptyCohortFunnel = {
    totalScrapedQueued: 0,
    mxVerifiedCount: 0,
    sentCount: 0,
    humanClickedCount: 0,
    demoLaunchedCount: 0,
    customMirrorCount: 0,
    trialProvisionedCount: 0,
    repliedCount: 0,
    touch3SentCount: 0,
    conciergeAutoRepliedCount: 0,
  };
  const emptySubjectBanditStats = ['a', 'b', 'c'].map((variant) => ({
    variant,
    sent: 0,
    humanClicks: 0,
    demoLaunches: 0,
    conversions: 0,
    conversionRatePct: 0,
  }));
  const emptyDeliverabilityCircuit = {
    state: enabled ? 'healthy' : 'paused',
    sent7d: 0,
    bounced7d: 0,
    bounceRatePct: 0,
  };
  const emptyStats = {
    enabled,
    totalUnclaimedVenuesWithWebsite: 0,
    totalUnclaimedVenuesMissingWebsite: 0,
    venuesCrawledCount: 0,
    venuesEmailsBackfilledCount: 0,
    venuesWithEmailCount: 0,
    seriesCrawledCount: 0,
    queuedCount: 0,
    touch1SentCount: 0,
    touch2SentCount: 0,
    touch3SentCount: 0,
    humanClickedRowsCount: 0,
    totalHumanClicks: 0,
    totalScannerPrefetches: 0,
    demoLaunchedCount: 0,
    demoFollowupCount: 0,
    customMirrorRequestedCount: 0,
    trialProvisionedCount: 0,
    conciergeAutoRepliedCount: 0,
    repliedCount: 0,
    bouncedCount: 0,
    unsubscribedCount: 0,
    fallbackRotatedCount: 0,
  };

  if (!adm || typeof adm.from !== 'function') {
    return {
      stats: emptyStats,
      items: [],
      multiChannelRooms: emptyMultiChannelRooms,
      cohortFunnel: emptyCohortFunnel,
      subjectBanditStats: emptySubjectBanditStats,
      deliverabilityCircuit: emptyDeliverabilityCircuit,
    };
  }

  const buildQueueQuery = (cols, rowLimit = 120) => {
    let q = adm.from('growth_auto_outreach_queue').select(cols);
    if (verticalFilter && ALLOWED_VERTICALS.includes(verticalFilter)) {
      q = q.eq('vertical', verticalFilter);
    }
    return q.order('updated_at', { ascending: false }).limit(rowLimit);
  };

  const loadQueueRows = async (rowLimit = 120) => {
    try {
      const res15 = await buildQueueQuery(PHASE15_AUTO_OUTREACH_SELECT, rowLimit);
      if (!res15?.error && Array.isArray(res15?.data)) {
        return res15;
      }
    } catch {
      /* fallback to Phase 14 columns */
    }
    try {
      const res14 = await buildQueueQuery(PHASE14_AUTO_OUTREACH_SELECT, rowLimit);
      if (!res14?.error && Array.isArray(res14?.data)) {
        return res14;
      }
    } catch {
      /* fallback to Phase 13 columns */
    }
    try {
      const res13 = await buildQueueQuery(PHASE13_AUTO_OUTREACH_SELECT, rowLimit);
      if (!res13?.error && Array.isArray(res13?.data)) {
        return res13;
      }
    } catch {
      /* fallback to Phase 12 base columns */
    }
    try {
      const res12 = await buildQueueQuery(PHASE12_AUTO_OUTREACH_SELECT, rowLimit);
      if (!res12?.error && Array.isArray(res12?.data)) {
        return res12;
      }
    } catch {
      /* fail-open queue read */
    }
    return { data: [], error: null };
  };

  try {
    const [
      autoQueueRes,
      unclaimedWithWebRes,
      unclaimedMissingWebRes,
      venuesCrawledRes,
      venuesEmailsBackfilledRes,
      venuesEmailRes,
      seriesCrawledRes,
      multiChannelRooms,
    ] = await Promise.all([
      loadQueueRows(500),
      Promise.resolve()
        .then(() =>
          adm
            .from('poker_venues')
            .select('id', { count: 'exact', head: true })
            .eq('is_active', true)
            .eq('commander_enabled', false)
            .eq('is_claimed', false)
            .not('website', 'is', null)
            .neq('id', 1996)
        )
        .catch(() => ({ count: 0 })),
      Promise.resolve()
        .then(() =>
          adm
            .from('poker_venues')
            .select('id', { count: 'exact', head: true })
            .eq('is_active', true)
            .eq('commander_enabled', false)
            .eq('is_claimed', false)
            .is('website', null)
            .neq('id', 1996)
        )
        .catch(() => ({ count: 0 })),
      Promise.resolve()
        .then(() =>
          adm
            .from('poker_venues')
            .select('id', { count: 'exact', head: true })
            .not('last_outreach_crawled_at', 'is', null)
        )
        .catch(() => ({ count: 0 })),
      Promise.resolve()
        .then(() =>
          adm
            .from('poker_venues')
            .select('id', { count: 'exact', head: true })
            .like('outreach_email_source', 'auto_crawler:%')
        )
        .catch(() => ({ count: 0 })),
      Promise.resolve()
        .then(() =>
          adm
            .from('poker_venues')
            .select('id', { count: 'exact', head: true })
            .not('email', 'is', null)
        )
        .catch(() => ({ count: 0 })),
      Promise.resolve()
        .then(() =>
          adm
            .from('poker_series')
            .select('id', { count: 'exact', head: true })
            .not('last_outreach_crawled_at', 'is', null)
        )
        .catch(() => ({ count: 0 })),
      loadMultiChannelNoEmailVenues(adm),
    ]);

    const fullList = Array.isArray(autoQueueRes?.data) ? autoQueueRes.data : [];
    const since7dIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    let queuedCount = 0;
    let touch1SentCount = 0;
    let touch2SentCount = 0;
    let touch3SentCount = 0;
    let mxVerifiedCount = 0;
    let humanClickedRowsCount = 0;
    let totalHumanClicks = 0;
    let totalScannerPrefetches = 0;
    let demoLaunchedCount = 0;
    let demoFollowupCount = 0;
    let customMirrorRequestedCount = 0;
    let trialProvisionedCount = 0;
    let conciergeAutoRepliedCount = 0;
    let repliedCount = 0;
    let bouncedCount = 0;
    let unsubscribedCount = 0;
    let fallbackRotatedCount = 0;
    let sent7d = 0;
    let bounced7d = 0;

    const banditBuckets = {
      a: { variant: 'a', sent: 0, humanClicks: 0, demoLaunches: 0, conversions: 0 },
      b: { variant: 'b', sent: 0, humanClicks: 0, demoLaunches: 0, conversions: 0 },
      c: { variant: 'c', sent: 0, humanClicks: 0, demoLaunches: 0, conversions: 0 },
    };

    const normalizedAll = fullList.map((r) => {
      const hasExplicitHumanClicks =
        r?.human_click_count !== undefined && r?.human_click_count !== null;
      const humanClickCount = hasExplicitHumanClicks
        ? Math.max(0, Number(r.human_click_count) || 0)
        : Math.max(0, Number(r?.click_count) || 0);
      const scannerPrefetchCount = Math.max(0, Number(r?.scanner_prefetch_count) || 0);
      const alternateEmails = Array.isArray(r?.alternate_emails)
        ? r.alternate_emails.filter((e) => typeof e === 'string' && e.trim())
        : [];
      const demoSurfacesExplored = Array.isArray(r?.demo_surfaces_explored)
        ? r.demo_surfaces_explored.filter((s) => typeof s === 'string' && s.trim())
        : [];
      const emailStr = typeof r?.prospect_email === 'string' ? r.prospect_email.trim() : '';
      const recipientDomain =
        r?.recipient_domain ||
        (emailStr.includes('@') ? emailStr.split('@')[1].toLowerCase() : null);
      const fallbackAttempted = Boolean(r?.fallback_attempted);
      const status = String(r?.outreach_status || 'queued');
      const touchCount = Math.max(0, Number(r?.touch_count) || 0);
      const metaObj =
        r?.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata)
          ? r.metadata
          : {};
      const rawVariant = String(r?.subject_variant || metaObj.subjectVariant || '')
        .trim()
        .toLowerCase();
      const subjectVariant = ['a', 'b', 'c'].includes(rawVariant) ? rawVariant : null;

      const wasSent =
        touchCount >= 1 ||
        Boolean(r?.touch1_sent_at) ||
        [
          'touch1_sent',
          'touch2_sent',
          'touch3_sent',
          'clicked',
          'replied',
          'claimed',
          'converted',
          'bounced',
          'unsubscribed',
        ].includes(status);
      const wasHumanClicked =
        humanClickCount > 0 ||
        (!hasExplicitHumanClicks && (Boolean(r?.first_clicked_at) || status === 'clicked'));
      const wasDemoLaunched =
        Boolean(r?.demo_launched_at) || demoSurfacesExplored.length > 0;
      const wasCustomMirror = Boolean(r?.custom_mirror_requested_at);
      const wasTrialProvisioned =
        Boolean(r?.trial_provisioned_at) ||
        Boolean(r?.provisioned_venue_id) ||
        status === 'converted';
      const wasReplied = Boolean(r?.replied_at) || status === 'replied';
      const wasTouch3Sent =
        touchCount >= 3 || Boolean(r?.touch3_sent_at) || status === 'touch3_sent';
      const wasConciergeAutoReplied = Boolean(r?.concierge_auto_replied_at);

      if (status === 'queued') queuedCount += 1;
      if (Boolean(r?.mx_verified_at)) mxVerifiedCount += 1;
      if (wasSent) touch1SentCount += 1;
      if (touchCount >= 2 || Boolean(r?.touch2_sent_at) || status === 'touch2_sent') {
        touch2SentCount += 1;
      }
      if (wasTouch3Sent) touch3SentCount += 1;
      if (wasHumanClicked) humanClickedRowsCount += 1;
      totalHumanClicks += humanClickCount;
      totalScannerPrefetches += scannerPrefetchCount;
      if (wasDemoLaunched) demoLaunchedCount += 1;
      if (Boolean(r?.demo_followup_sent_at)) demoFollowupCount += 1;
      if (wasCustomMirror) customMirrorRequestedCount += 1;
      if (wasTrialProvisioned) trialProvisionedCount += 1;
      if (wasConciergeAutoReplied) conciergeAutoRepliedCount += 1;
      if (wasReplied) repliedCount += 1;
      if (status === 'bounced') bouncedCount += 1;
      if (status === 'unsubscribed') unsubscribedCount += 1;
      if (fallbackAttempted) fallbackRotatedCount += 1;

      const sentInLast7d = Boolean(
        (r?.touch1_sent_at && String(r.touch1_sent_at) >= since7dIso) ||
          (r?.touch2_sent_at && String(r.touch2_sent_at) >= since7dIso) ||
          (r?.touch3_sent_at && String(r.touch3_sent_at) >= since7dIso) ||
          (wasSent && r?.updated_at && String(r.updated_at) >= since7dIso)
      );
      if (sentInLast7d) sent7d += 1;
      if (status === 'bounced' && (!r?.updated_at || String(r.updated_at) >= since7dIso)) {
        bounced7d += 1;
      }

      if (subjectVariant && wasSent) {
        const bucket = banditBuckets[subjectVariant];
        bucket.sent += 1;
        if (wasHumanClicked) bucket.humanClicks += 1;
        if (wasDemoLaunched) bucket.demoLaunches += 1;
        if (wasTrialProvisioned || wasCustomMirror || wasReplied || status === 'claimed') {
          bucket.conversions += 1;
        }
      }

      return {
        ...r,
        outreach_status: status,
        touch_count: touchCount,
        human_click_count: humanClickCount,
        scanner_prefetch_count: scannerPrefetchCount,
        demo_surfaces_explored: demoSurfacesExplored,
        alternate_emails: alternateEmails,
        fallback_attempted: fallbackAttempted,
        mx_verified_at: r?.mx_verified_at || null,
        demo_launched_at: r?.demo_launched_at || null,
        demo_followup_sent_at: r?.demo_followup_sent_at || null,
        custom_mirror_requested_at: r?.custom_mirror_requested_at || null,
        trial_provisioned_at: r?.trial_provisioned_at || null,
        provisioned_venue_id: r?.provisioned_venue_id ?? null,
        touch3_sent_at: r?.touch3_sent_at || null,
        concierge_auto_replied_at: r?.concierge_auto_replied_at || null,
        subject_variant: subjectVariant,
        prospect_timezone: r?.prospect_timezone || null,
        referred_email: r?.referred_email || null,
        reply_intent: r?.reply_intent || null,
        smart_reply_draft: r?.smart_reply_draft || null,
        recipient_domain: recipientDomain,
      };
    });

    const items = normalizedAll.slice(0, 120);
    const cohortFunnel = {
      totalScrapedQueued: fullList.length,
      mxVerifiedCount,
      sentCount: touch1SentCount,
      humanClickedCount: humanClickedRowsCount,
      demoLaunchedCount,
      customMirrorCount: customMirrorRequestedCount,
      trialProvisionedCount,
      repliedCount,
      touch3SentCount,
      conciergeAutoRepliedCount,
    };

    const subjectBanditStats = ['a', 'b', 'c'].map((vKey) => {
      const b = banditBuckets[vKey];
      const conversionRatePct =
        b.sent > 0 ? Number(((b.conversions / b.sent) * 100).toFixed(1)) : 0;
      return {
        variant: vKey,
        sent: b.sent,
        humanClicks: b.humanClicks,
        demoLaunches: b.demoLaunches,
        conversions: b.conversions,
        conversionRatePct,
      };
    });

    const effectiveSent7d = Math.max(sent7d, bounced7d);
    const bounceRatePct =
      effectiveSent7d > 0 ? Number(((bounced7d / effectiveSent7d) * 100).toFixed(2)) : 0;
    const circuitState = !enabled
      ? 'paused'
      : (effectiveSent7d >= 20 && bounceRatePct >= 5) || bounced7d >= 8
        ? 'tripped'
        : effectiveSent7d >= 10 && bounceRatePct >= 3
          ? 'elevated'
          : 'healthy';
    const deliverabilityCircuit = {
      state: circuitState,
      sent7d: effectiveSent7d,
      bounced7d,
      bounceRatePct,
    };

    return {
      stats: {
        enabled,
        totalUnclaimedVenuesWithWebsite: Math.max(0, Number(unclaimedWithWebRes?.count || 0)),
        totalUnclaimedVenuesMissingWebsite: Math.max(0, Number(unclaimedMissingWebRes?.count || 0)),
        venuesCrawledCount: Math.max(0, Number(venuesCrawledRes?.count || 0)),
        venuesEmailsBackfilledCount: Math.max(0, Number(venuesEmailsBackfilledRes?.count || 0)),
        venuesWithEmailCount: Math.max(0, Number(venuesEmailRes?.count || 0)),
        seriesCrawledCount: Math.max(0, Number(seriesCrawledRes?.count || 0)),
        queuedCount,
        touch1SentCount,
        touch2SentCount,
        touch3SentCount,
        humanClickedRowsCount,
        totalHumanClicks,
        totalScannerPrefetches,
        demoLaunchedCount,
        demoFollowupCount,
        customMirrorRequestedCount,
        trialProvisionedCount,
        conciergeAutoRepliedCount,
        repliedCount,
        bouncedCount,
        unsubscribedCount,
        fallbackRotatedCount,
      },
      items,
      allItems: normalizedAll,
      multiChannelRooms: multiChannelRooms || emptyMultiChannelRooms,
      cohortFunnel,
      subjectBanditStats,
      deliverabilityCircuit,
    };
  } catch {
    return {
      stats: emptyStats,
      items: [],
      allItems: [],
      multiChannelRooms: emptyMultiChannelRooms,
      cohortFunnel: emptyCohortFunnel,
      subjectBanditStats: emptySubjectBanditStats,
      deliverabilityCircuit: emptyDeliverabilityCircuit,
    };
  }
}

function buildAttributionMatrix(capturedRows = []) {
  const reelsMap = new Map();
  for (const spec of REEL_KEYWORD_MATRIX_SPECS) {
    const cfg = VERTICAL_CONFIG[spec.vertical] || VERTICAL_CONFIG.home_games;
    reelsMap.set(spec.id, {
      key: spec.id,
      keyword: spec.keyword,
      label: `${spec.id.toUpperCase()} (${spec.keyword} - ${cfg.label})`,
      captures: 0,
      step2Unlocked: 0,
      convertedAccounts: 0,
    });
  }

  const campaignsMap = new Map();
  const partnersMap = new Map();

  const bumpBucket = (bucket, step2, converted) => {
    bucket.captures += 1;
    if (step2) bucket.step2Unlocked += 1;
    if (converted) bucket.convertedAccounts += 1;
  };

  for (const rawRow of Array.isArray(capturedRows) ? capturedRows : []) {
    if (!rawRow || typeof rawRow !== 'object') continue;
    const tc =
      rawRow.tool_config && typeof rawRow.tool_config === 'object' && !Array.isArray(rawRow.tool_config)
        ? rawRow.tool_config
        : {};
    if (rawRow.merged_into_lead_id || tc.mergedIntoLeadId) continue;
    if (tc.isSyntheticProbe === true || rawRow.is_synthetic_probe === true) continue;
    if (
      isSyntheticOrInternalLeadContact({
        email: rawRow.email,
        displayName: rawRow.display_name,
        organizationName: rawRow.organization_name,
        userId: rawRow.converted_user_id,
        ownerUserId: OWNER_USER_ID,
      })
    ) {
      continue;
    }

    const step2 = Number(rawRow.step_completed) >= 2;
    const converted = Boolean(rawRow.converted_user_id);
    const ft =
      tc.firstTouchUtm && typeof tc.firstTouchUtm === 'object' && !Array.isArray(tc.firstTouchUtm)
        ? tc.firstTouchUtm
        : {};

    const utmContent = String(
      ft.utm_content || ft.acquisition_utm_content || rawRow.utm_content || ''
    ).trim();
    const utmCampaign = String(
      ft.utm_campaign || ft.acquisition_utm_campaign || rawRow.utm_campaign || ''
    ).trim();
    const sourceRef = String(rawRow.source_ref_code || '').trim();

    // 1. Reel attribution (reel_01..reel_08 from firstTouchUtm.utm_content / utm_campaign / source_ref_code)
    const combinedReelToken = `${utmContent} ${utmCampaign} ${sourceRef}`.toLowerCase();
    const explicitReelMatch = /\breel[_-]?0?([1-8])\b/.exec(combinedReelToken);
    if (explicitReelMatch) {
      const reelKey = `reel_0${explicitReelMatch[1]}`;
      if (reelsMap.has(reelKey)) {
        bumpBucket(reelsMap.get(reelKey), step2, converted);
      }
    } else if (utmContent) {
      const kwMatch = matchCommentKeyword(utmContent);
      const matchedSpec = kwMatch
        ? REEL_KEYWORD_MATRIX_SPECS.find((s) => s.vertical === kwMatch.vertical)
        : null;
      if (matchedSpec && reelsMap.has(matchedSpec.id)) {
        bumpBucket(reelsMap.get(matchedSpec.id), step2, converted);
      }
    }

    // 2. UTM Campaign attribution
    if (utmCampaign) {
      const campKey = utmCampaign.toLowerCase().slice(0, 100);
      if (!campaignsMap.has(campKey)) {
        campaignsMap.set(campKey, {
          key: campKey,
          label: utmCampaign.slice(0, 100),
          captures: 0,
          step2Unlocked: 0,
          convertedAccounts: 0,
        });
      }
      bumpBucket(campaignsMap.get(campKey), step2, converted);
    }

    // 3. Partner attribution (CREATOR-* / DEALER-*)
    const rawPartner = String(
      rawRow.dealer_referral_code || tc.creatorReferralCode || tc.creatorCode || ''
    )
      .trim()
      .toUpperCase();
    if (/^(?:CREATOR|DEALER)-[A-Z0-9-]+$/.test(rawPartner)) {
      if (!partnersMap.has(rawPartner)) {
        partnersMap.set(rawPartner, {
          key: rawPartner,
          label: rawPartner,
          captures: 0,
          step2Unlocked: 0,
          convertedAccounts: 0,
        });
      }
      bumpBucket(partnersMap.get(rawPartner), step2, converted);
    }
  }

  const finalize = (bucket) => {
    const conversionRate =
      bucket.captures > 0
        ? Number(((bucket.convertedAccounts / bucket.captures) * 100).toFixed(1))
        : 0;
    return {
      key: bucket.key,
      ...(bucket.keyword ? { keyword: bucket.keyword } : {}),
      label: bucket.label,
      captures: bucket.captures,
      step2Unlocked: bucket.step2Unlocked,
      convertedAccounts: bucket.convertedAccounts,
      registeredAccounts: bucket.convertedAccounts,
      convertedUsers: bucket.convertedAccounts,
      conversionRate,
      conversionRatePct: conversionRate,
    };
  };

  const sortBuckets = (list) =>
    list.sort(
      (a, b) =>
        b.convertedAccounts - a.convertedAccounts ||
        b.step2Unlocked - a.step2Unlocked ||
        b.captures - a.captures
    );

  return {
    reels: [...reelsMap.values()].map(finalize),
    utmCampaigns: sortBuckets([...campaignsMap.values()].map(finalize)).slice(0, 25),
    partners: sortBuckets([...partnersMap.values()].map(finalize)).slice(0, 30),
  };
}

function buildReelKeywordVelocityMatrix({
  capturedRows = [],
  socialLeads = [],
  commentDmReceipts = [],
} = {}) {
  const byVert = new Map();
  for (const spec of REEL_KEYWORD_MATRIX_SPECS) {
    byVert.set(spec.vertical, {
      captures: 0,
      step2Unlocked: 0,
      convertedUsers: 0,
      socialCommentsMatched: 0,
      seenCommentRefs: new Set(),
    });
  }

  for (const rawCap of Array.isArray(capturedRows) ? capturedRows : []) {
    if (!rawCap || typeof rawCap !== 'object') continue;
    if (rawCap.merged_into_lead_id || rawCap.tool_config?.mergedIntoLeadId) continue;
    const projected = rawCap.b2b_domain_tier ? rawCap : projectCapturedLeadRow(rawCap);
    const bucket = byVert.get(projected.vertical);
    if (!bucket) continue;
    bucket.captures += 1;
    if (Number(projected.step_completed) >= 2) bucket.step2Unlocked += 1;
    if (projected.converted_user_id) bucket.convertedUsers += 1;
  }

  for (const receipt of Array.isArray(commentDmReceipts) ? commentDmReceipts : []) {
    if (!receipt || typeof receipt !== 'object') continue;
    const kwMatch = matchCommentKeyword(receipt.keyword_matched || '');
    const resolvedVert = kwMatch?.vertical || receipt.vertical || null;
    const bucket = resolvedVert ? byVert.get(resolvedVert) : null;
    if (!bucket) continue;
    if (receipt.ref_code) bucket.seenCommentRefs.add(String(receipt.ref_code));
    bucket.socialCommentsMatched += 1;
  }

  for (const lead of Array.isArray(socialLeads) ? socialLeads : []) {
    if (!lead || typeof lead !== 'object') continue;
    if (lead.ref_code && byVert.get(lead.vertical)?.seenCommentRefs.has(String(lead.ref_code))) {
      continue;
    }
    const isCommentSource =
      lead.source_kind === 'inbound_comment' || lead.source_kind === 'comment';
    const kwMatch = matchCommentKeyword(lead.raw_text || '');
    if (isCommentSource && byVert.has(lead.vertical)) {
      byVert.get(lead.vertical).socialCommentsMatched += 1;
    } else if (kwMatch?.vertical && byVert.has(kwMatch.vertical)) {
      byVert.get(kwMatch.vertical).socialCommentsMatched += 1;
    }
  }

  return REEL_KEYWORD_MATRIX_SPECS.map((spec) => {
    const b = byVert.get(spec.vertical);
    const cfg = VERTICAL_CONFIG[spec.vertical] || VERTICAL_CONFIG.home_games;
    return {
      id: spec.id,
      keyword: spec.keyword,
      vertical: spec.vertical,
      label: cfg.label,
      route: spec.route,
      captures: b.captures,
      step2Unlocked: b.step2Unlocked,
      convertedUsers: b.convertedUsers,
      socialCommentsMatched: b.socialCommentsMatched,
    };
  });
}

const VERTICAL_INGEST_ALIASES = Object.freeze({
  home_game: 'home_games',
  'home-game': 'home_games',
  poker_club: 'poker_clubs',
  'poker-club': 'poker_clubs',
  charity: 'charities',
  'charity-poker': 'charities',
  charity_poker: 'charities',
  online_player: 'online_players',
  'play-online': 'online_players',
  casino_vendor: 'casino_vendors',
  'casino-vendor': 'casino_vendors',
  'campus-league': 'college_corporate',
  campus_league: 'college_corporate',
  bar_league: 'bar_leagues',
  'bar-league': 'bar_leagues',
  'bar-leagues': 'bar_leagues',
  pub_leagues: 'bar_leagues',
  creator: 'creators',
  streamer: 'creators',
});

function resolveValidVertical(rawVertical) {
  if (rawVertical === undefined || rawVertical === null || String(rawVertical).trim() === '') {
    return { ok: true, vertical: 'home_games' };
  }
  const norm = String(rawVertical).trim().toLowerCase();
  const mapped = VERTICAL_INGEST_ALIASES[norm] || norm;
  if (ALLOWED_VERTICALS.includes(mapped)) {
    return { ok: true, vertical: mapped };
  }
  return {
    ok: false,
    vertical: null,
    error: `Invalid Vertical "${norm}". Allowed Verticals: ${ALLOWED_VERTICALS.join(', ')}`,
  };
}

function sha256HexOrEmpty(normalized) {
  if (!normalized) return '';
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function hashEmailLookalike(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) return '';
  return sha256HexOrEmpty(clean);
}

function hashPhoneLookalike(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return sha256HexOrEmpty(digits);
}

function hashGeoTokenLookalike(raw) {
  const clean = String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  return sha256HexOrEmpty(clean);
}

function csvSafeEnum(raw, fallback = 'unknown') {
  const clean = String(raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return clean || fallback;
}

function escapeCsvCell(raw) {
  if (raw === null || raw === undefined) return '';
  let str = String(raw).replace(/\r\n|\r|\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const SEGMENT_CSV_HEADER =
  'record_type,id,organization_name,contact_name,vertical,status,email,phone,city,state,tables,website_url,contact_form_url,facebook_url,preview_url,created_at';

export function buildSegmentedCrmExportPayload(rows = [], format = 'csv', segment = 'all') {
  const safeSegment = ALLOWED_EXPORT_SEGMENTS.has(segment) ? segment : 'all';
  if (format === 'json') {
    return {
      contentType: 'application/json; charset=utf-8',
      filename: `smarter-poker-growth-crm-${safeSegment}.json`,
      body: JSON.stringify(
        {
          ok: true,
          segment: safeSegment,
          count: rows.length,
          generatedAt: new Date().toISOString(),
          rows,
        },
        null,
        2
      ),
    };
  }
  const lines = [SEGMENT_CSV_HEADER];
  for (const r of rows) {
    const cells = [
      r.record_type || '',
      r.id || '',
      r.organization_name || '',
      r.contact_name || '',
      r.vertical || '',
      r.status || '',
      r.email || '',
      r.phone || '',
      r.city || '',
      r.state || '',
      r.tables ?? '',
      r.website_url || '',
      r.contact_form_url || '',
      r.facebook_url || '',
      r.preview_url || '',
      r.created_at || '',
    ].map(escapeCsvCell);
    lines.push(cells.join(','));
  }
  return {
    contentType: 'text/csv; charset=utf-8',
    filename: `smarter-poker-growth-crm-${safeSegment}.csv`,
    body: `${lines.join('\r\n')}\r\n`,
  };
}

async function exportSegmentedGrowthCrm(adm, res, format = 'csv', rawSegment = 'all') {
  const cleanSegment = String(rawSegment || 'all').trim().toLowerCase() || 'all';
  if (!ALLOWED_EXPORT_SEGMENTS.has(cleanSegment)) {
    return res.status(400).json({
      error: `Invalid segment "${cleanSegment}". Allowed segments: ${[...ALLOWED_EXPORT_SEGMENTS].join(', ')}`,
    });
  }

  const verticalFilter = ['poker_clubs', 'charities', 'home_games', 'online_players'].includes(
    cleanSegment
  )
    ? cleanSegment
    : '';

  const [capRes, autoOutreachSummary] = await Promise.all([
    Promise.resolve()
      .then(() => {
        let q = adm
          .from('growth_captured_leads')
          .select(
            'id, created_at, vertical, role_type, table_code, step_completed, display_name, organization_name, email, phone_e164, city, state, table_count, triage_status, whale_score, tool_config'
          )
          .order('created_at', { ascending: false })
          .limit(1500);
        if (verticalFilter) {
          q = q.eq('vertical', toDbGrowthVertical(verticalFilter));
        }
        return q;
      })
      .catch(() => ({ data: [], error: null })),
    loadAutonomousOutreachPipelineSummary(adm, { verticalFilter }),
  ]);

  const buckets = splitMultiChannelNoEmailBuckets(
    autoOutreachSummary.multiChannelRooms?.items || [],
    autoOutreachSummary.items || []
  );

  const exportRows = [];

  if (cleanSegment === 'phone_only_dialer') {
    for (const room of buckets.phoneOnlyRooms.items) {
      exportRows.push({
        record_type: 'phone_only_dialer',
        id: String(room.id || ''),
        organization_name: room.name || '',
        contact_name: '',
        vertical: 'poker_clubs',
        status: 'unclaimed_phone_ready',
        email: '',
        phone: room.phone || '',
        city: room.city || '',
        state: room.state || '',
        tables: room.pokerTables ?? '',
        website_url: room.website || '',
        contact_form_url: room.contactFormUrl || '',
        facebook_url: room.facebookUrl || '',
        preview_url: room.demoLink || `/preview/${encodeURIComponent(String(room.id || 'room'))}`,
        created_at: '',
      });
    }
  } else if (cleanSegment === 'trapped_fb_form') {
    for (const room of buckets.trappedFbFormVenues.items) {
      exportRows.push({
        record_type: 'trapped_fb_form',
        id: String(room.id || ''),
        organization_name: room.name || '',
        contact_name: '',
        vertical: 'poker_clubs',
        status: 'unclaimed_fb_or_form',
        email: '',
        phone: room.phone || '',
        city: room.city || '',
        state: room.state || '',
        tables: room.pokerTables ?? '',
        website_url: room.website || '',
        contact_form_url: room.contactFormUrl || '',
        facebook_url: room.facebookUrl || '',
        preview_url: room.demoLink || `/preview/${encodeURIComponent(String(room.id || 'room'))}`,
        created_at: '',
      });
    }
  } else {
    if (cleanSegment !== 'auto_outreach') {
      for (const rawCap of Array.isArray(capRes?.data) ? capRes.data : []) {
        const c = projectCapturedLeadRow(rawCap);
        if (c.merged_into_lead_id) continue;
        if (verticalFilter && c.vertical !== verticalFilter) continue;
        exportRows.push({
          record_type: 'captured_lead',
          id: String(c.id || ''),
          organization_name: c.organization_name || '',
          contact_name: c.display_name || '',
          vertical: c.vertical || '',
          status: c.triage_status || 'new',
          email: c.email || '',
          phone: c.phone_e164 || '',
          city: c.city || '',
          state: c.state || '',
          tables: c.table_count ?? '',
          website_url: '',
          contact_form_url: '',
          facebook_url: '',
          preview_url: c.organization_name
            ? `/club-commander/demo?org=${encodeURIComponent(c.organization_name)}`
            : '',
          created_at: c.created_at || '',
        });
      }
    }

    if (
      cleanSegment === 'all' ||
      cleanSegment === 'auto_outreach' ||
      cleanSegment === 'poker_clubs' ||
      cleanSegment === 'charities'
    ) {
      for (const q of autoOutreachSummary.items || []) {
        if (verticalFilter && q.vertical && q.vertical !== verticalFilter) continue;
        const meta = q.metadata && typeof q.metadata === 'object' ? q.metadata : {};
        exportRows.push({
          record_type: 'auto_outreach',
          id: String(q.id || ''),
          organization_name: q.organization_name || '',
          contact_name: q.prospect_name || '',
          vertical: q.vertical || 'poker_clubs',
          status: q.outreach_status || 'queued',
          email: q.prospect_email || '',
          phone: q.prospect_phone || '',
          city: q.city || '',
          state: q.state || '',
          tables: meta.pokerTables ?? meta.roi_tables ?? '',
          website_url: q.website_url || '',
          contact_form_url: meta.contactFormUrl || meta.contact_form_url || '',
          facebook_url: meta.facebookUrl || meta.facebook_url || '',
          preview_url: q.demo_url || q.prebuilt_asset_url || '',
          created_at: q.created_at || '',
        });
      }
    }
  }

  const built = buildSegmentedCrmExportPayload(exportRows, format, cleanSegment);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', built.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${built.filename}"`);
  return res.status(200).send(built.body);
}

const CAPTURED_CSV_HEADER =
  'id,created_at,vertical,table_code,step_completed,organizer_name,email,phone,city,state,whale_score,b2b_domain_tier,triage_status,demo_requested_at,dealer_referral_code,converted_user_id';

async function exportCapturedLeadsCsv(adm, res, rawVerticalFilter = '') {
  let csvQuery = adm
    .from('growth_captured_leads')
    .select(
      'id, created_at, vertical, role_type, table_code, step_completed, display_name, organization_name, email, phone_e164, city, state, dealer_referral_code, converted_user_id, triage_status, whale_score, tool_config'
    )
    .order('created_at', { ascending: false })
    .limit(1000);

  const requestedVert = rawVerticalFilter
    ? resolveValidVertical(rawVerticalFilter)
    : { ok: false, vertical: null };
  if (requestedVert.ok && rawVerticalFilter) {
    csvQuery = csvQuery.eq('vertical', toDbGrowthVertical(requestedVert.vertical));
  }

  const { data: rows, error: csvErr } = await csvQuery;
  if (csvErr) {
    return res.status(500).json({ error: 'Failed To Export Captured Leads CSV.' });
  }

  const csvLines = [CAPTURED_CSV_HEADER];
  for (const rawRow of rows || []) {
    const r = projectCapturedLeadRow(rawRow);
    if (r.merged_into_lead_id) continue;
    if (requestedVert.ok && rawVerticalFilter && r.vertical !== requestedVert.vertical) {
      continue;
    }
    const organizerName = r.organization_name || r.display_name || '';
    const cells = [
      r.id || '',
      r.created_at || '',
      r.vertical || '',
      r.table_code || '',
      Number(r.step_completed) >= 2 ? 2 : 1,
      organizerName,
      r.email || '',
      r.phone_e164 || '',
      r.city || '',
      r.state || '',
      Number.isFinite(Number(r.whale_score)) ? Number(r.whale_score) : '',
      r.b2b_domain_tier || 'freemail',
      r.triage_status || 'new',
      r.demo_requested_at || '',
      r.dealer_referral_code || '',
      r.converted_user_id || '',
    ].map(escapeCsvCell);
    csvLines.push(cells.join(','));
  }

  const vertSuffix =
    requestedVert.ok && rawVerticalFilter ? `-${requestedVert.vertical}` : '';
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="smarter-poker-captured-leads${vertSuffix}.csv"`
  );
  return res.status(200).send(`${csvLines.join('\r\n')}\r\n`);
}

function computeDuplicateLeadGroups(capturedRows = []) {
  const emailBuckets = new Map();
  const phoneBuckets = new Map();

  for (const row of Array.isArray(capturedRows) ? capturedRows : []) {
    if (!row?.id) continue;
    if (row.merged_into_lead_id || row.tool_config?.mergedIntoLeadId) continue;

    const cleanEmail =
      typeof row.email === 'string' && row.email.trim().includes('@')
        ? row.email.trim().toLowerCase()
        : null;
    const cleanPhone = row.phone_e164 ? normalizePhoneE164(row.phone_e164) : null;

    if (cleanEmail) {
      const eKey = `email:${cleanEmail}`;
      if (!emailBuckets.has(eKey)) emailBuckets.set(eKey, []);
      emailBuckets.get(eKey).push(row);
    }
    if (cleanPhone) {
      const pKey = `phone:${cleanPhone}`;
      if (!phoneBuckets.has(pKey)) phoneBuckets.set(pKey, []);
      phoneBuckets.get(pKey).push(row);
    }
  }

  const rankPrimary = (a, b) => {
    const aConv = a.converted_user_id ? 1 : 0;
    const bConv = b.converted_user_id ? 1 : 0;
    if (bConv !== aConv) return bConv - aConv;
    const aStep = Number(a.step_completed || 1);
    const bStep = Number(b.step_completed || 1);
    if (bStep !== aStep) return bStep - aStep;
    const aWhale = Number(a.whale_score || 0);
    const bWhale = Number(b.whale_score || 0);
    if (bWhale !== aWhale) return bWhale - aWhale;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  };

  const seenIdSets = new Set();
  const groups = [];

  const collectFromMap = (bucketMap, matchType) => {
    for (const [contactKey, list] of bucketMap.entries()) {
      const uniqueById = new Map();
      for (const item of list) uniqueById.set(item.id, item);
      if (uniqueById.size < 2) continue;

      const sorted = [...uniqueById.values()].sort(rankPrimary);
      const idSignature = [...uniqueById.keys()].sort().join('|');
      if (seenIdSets.has(idSignature)) continue;
      seenIdSets.add(idSignature);

      const primary = sorted[0];
      const duplicateIds = sorted.slice(1).map((r) => r.id);
      const tableCodes = [...new Set(sorted.map((r) => r.table_code).filter(Boolean))];
      const verticals = [...new Set(sorted.map((r) => r.vertical).filter(Boolean))];
      const organizerName =
        sorted.map((r) => r.organization_name || r.display_name).find(Boolean) || null;

      groups.push({
        contactKey,
        matchType,
        count: sorted.length,
        primaryId: primary.id,
        duplicateIds,
        tableCodes,
        verticals,
        organizerName,
      });
    }
  };

  collectFromMap(emailBuckets, 'email');
  collectFromMap(phoneBuckets, 'phone');

  groups.sort((a, b) => b.count - a.count);
  return groups.slice(0, 25);
}

function buildWebhookHealth(env = process.env) {
  const metaSecretConfigured = Boolean(
    String(env.META_SOCIAL_DM_APP_SECRET || env.META_LEADS_APP_SECRET || '').trim()
  );
  const metaVerifyTokenConfigured = Boolean(
    String(env.META_SOCIAL_DM_VERIFY_TOKEN || env.META_LEADS_VERIFY_TOKEN || '').trim()
  );
  const metaAccessTokenConfigured = Boolean(
    String(
      env.META_SOCIAL_PAGE_ACCESS_TOKEN ||
        env.META_IG_ACCESS_TOKEN ||
        env.META_SOCIAL_IG_ACCESS_TOKEN ||
        ''
    ).trim()
  );
  const metaReady = Boolean(
    metaSecretConfigured && metaVerifyTokenConfigured && metaAccessTokenConfigured
  );
  const twilioInboundConfigured = Boolean(
    String(env.TWILIO_AUTH_TOKEN || '').trim() &&
      String(env.TWILIO_PHONE_NUMBER || env.TWILIO_FROM_NUMBER || '').trim()
  );
  const resendConfigured = Boolean(resendApiKey(env));
  const vapidConfigured = Boolean(
    String(env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || env.VAPID_PUBLIC_KEY || '').trim() &&
      String(env.VAPID_PRIVATE_KEY || '').trim()
  );

  return {
    metaSecretConfigured,
    metaVerifyTokenConfigured,
    metaAccessTokenConfigured,
    twilioInboundConfigured,
    resendConfigured,
    vapidConfigured,
    metaCommentToDm: metaReady,
    twilioInboundScanToText: twilioInboundConfigured,
    resendCaptureReceipts: resendConfigured,
  };
}

function buildWebhookDiagnostics(env = process.env) {
  const metaVerifyTokenConfigured = Boolean(
    String(env.META_SOCIAL_DM_VERIFY_TOKEN || env.META_LEADS_VERIFY_TOKEN || '').trim()
  );
  const metaAppSecretConfigured = Boolean(
    String(env.META_SOCIAL_DM_APP_SECRET || env.META_LEADS_APP_SECRET || '').trim()
  );
  const igAccessTokenConfigured = Boolean(
    String(
      env.META_IG_ACCESS_TOKEN ||
        env.META_SOCIAL_IG_ACCESS_TOKEN ||
        env.META_SOCIAL_PAGE_ACCESS_TOKEN ||
        ''
    ).trim()
  );
  const pageAccessTokenConfigured = Boolean(
    String(env.META_SOCIAL_PAGE_ACCESS_TOKEN || '').trim()
  );
  const resendConfigured = Boolean(resendApiKey(env));
  const twilioConfigured = Boolean(
    String(env.TWILIO_ACCOUNT_SID || '').trim() &&
      String(env.TWILIO_AUTH_TOKEN || '').trim() &&
      String(env.TWILIO_PHONE_NUMBER || env.TWILIO_FROM_NUMBER || '').trim()
  );
  const twilioInboundConfigured = Boolean(
    String(env.TWILIO_AUTH_TOKEN || '').trim() &&
      String(env.TWILIO_PHONE_NUMBER || env.TWILIO_FROM_NUMBER || '').trim()
  );
  const vapidConfigured = Boolean(
    String(env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || env.VAPID_PUBLIC_KEY || '').trim() &&
      String(env.VAPID_PRIVATE_KEY || '').trim()
  );

  return {
    metaVerifyTokenConfigured,
    metaAppSecretConfigured,
    metaSecretConfigured: metaAppSecretConfigured,
    igAccessTokenConfigured,
    pageAccessTokenConfigured,
    metaAccessTokenConfigured: Boolean(pageAccessTokenConfigured || igAccessTokenConfigured),
    resendConfigured,
    twilioConfigured,
    twilioInboundConfigured,
    vapidConfigured,
    callbackUrl: 'https://smarter.poker/api/webhooks/social-comment-dm',
  };
}

function daysSinceIso(isoStr, nowMs = Date.now()) {
  if (!isoStr) return null;
  const ts = Date.parse(isoStr);
  if (!Number.isFinite(ts)) return null;
  return Math.max(0, Math.floor((nowMs - ts) / 86400000));
}

function buildOrphanedVenues(venueRows, demandRows) {
  const demandBySlug = new Map();
  const demandByCityState = new Map();

  for (const d of demandRows) {
    const reqCount = Number(d.player_request_count || 0);
    if (d.venue_slug) {
      const slugKey = String(d.venue_slug).trim().toLowerCase();
      const prev = demandBySlug.get(slugKey);
      if (!prev || reqCount > Number(prev.player_request_count || 0)) {
        demandBySlug.set(slugKey, d);
      }
    }
    const cityKey = `${String(d.city || '').trim().toLowerCase()}|${String(d.state || '').trim().toLowerCase()}`;
    if (cityKey !== '|') {
      const prevCity = demandByCityState.get(cityKey);
      if (!prevCity || reqCount > Number(prevCity.player_request_count || 0)) {
        demandByCityState.set(cityKey, d);
      }
    }
  }

  const matchedSlugs = new Set();
  const merged = [];

  for (const v of venueRows) {
    const slugKey = String(v.slug || '').trim().toLowerCase();
    const cityKey = `${String(v.city || '').trim().toLowerCase()}|${String(v.state || '').trim().toLowerCase()}`;
    const demandMatch = (slugKey && demandBySlug.get(slugKey)) || demandByCityState.get(cityKey) || null;
    if (slugKey && demandBySlug.has(slugKey)) matchedSlugs.add(slugKey);

    const staleDays =
      demandMatch?.stale_days ??
      daysSinceIso(v.last_verified_at || v.last_scraped_at);
    const isUnclaimed = v.is_claimed !== true;
    const isStale = staleDays === null || staleDays >= 30;
    if (!isUnclaimed && !isStale && !demandMatch) continue;

    const playerRequestCount = Number(demandMatch?.player_request_count || 0);
    const orphanReason =
      demandMatch?.orphan_reason ||
      (isUnclaimed && isStale
        ? 'unclaimed_and_stale_schedule'
        : isUnclaimed
          ? 'unclaimed_directory_room'
          : 'stale_schedule');

    merged.push({
      venueId: v.id,
      slug: v.slug || demandMatch?.venue_slug || null,
      name: v.name || demandMatch?.venue_name || 'Local Poker Room',
      city: v.city || demandMatch?.city || null,
      state: v.state || demandMatch?.state || null,
      venueType: v.venue_type || null,
      isClaimed: Boolean(v.is_claimed),
      commanderEnabled: Boolean(v.commander_enabled),
      staleDays,
      orphanReason,
      playerRequestCount,
      claimAlertReady: Boolean(demandMatch?.claim_alert_ready || playerRequestCount >= 3),
      lastRequestedAt: demandMatch?.last_requested_at || null,
    });
  }

  for (const d of demandRows) {
    const slugKey = String(d.venue_slug || '').trim().toLowerCase();
    if (slugKey && matchedSlugs.has(slugKey)) continue;
    if (merged.some((m) => m.slug && slugKey && String(m.slug).toLowerCase() === slugKey)) continue;
    const reqCount = Number(d.player_request_count || 0);
    merged.push({
      venueId: null,
      slug: d.venue_slug || null,
      name: d.venue_name || `${d.city || 'Local'} Requested Poker Room`,
      city: d.city || null,
      state: d.state || null,
      venueType: null,
      isClaimed: false,
      commanderEnabled: false,
      staleDays: d.stale_days ?? null,
      orphanReason: d.orphan_reason || 'player_reverse_demand_unclaimed',
      playerRequestCount: reqCount,
      claimAlertReady: Boolean(d.claim_alert_ready || reqCount >= 3),
      lastRequestedAt: d.last_requested_at || null,
    });
  }

  merged.sort((a, b) => {
    if (b.playerRequestCount !== a.playerRequestCount) {
      return b.playerRequestCount - a.playerRequestCount;
    }
    return (b.staleDays ?? 0) - (a.staleDays ?? 0);
  });

  return merged.slice(0, 60);
}

async function verifyAdmin(req, url, anonKey, srKey) {
  if (authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret')) {
    return { ok: true, userId: null, machine: true };
  }
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Auth Token Required' };
  }
  const sb = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: userData, error: uErr } = await sb.auth.getUser(auth.slice(7));
  if (uErr || !userData?.user) {
    return { ok: false, status: 401, error: 'Invalid Or Expired Token' };
  }
  const adm = createClient(url, srKey, { auth: { persistSession: false } });
  const { data: profile, error: pErr } = await adm
    .from('profiles')
    .select('is_admin, role')
    .eq('id', userData.user.id)
    .maybeSingle();
  if (pErr || !profile || (profile.is_admin !== true && !ADMIN_ROLES.has(profile.role))) {
    return { ok: false, status: 403, error: 'Forbidden - Admin Only' };
  }
  return { ok: true, userId: userData.user.id, machine: false };
}

async function ensureWriteSecondFactor(req, gate) {
  if (gate?.machine === true || req.adminSecondFactor?.kind === 'machine') {
    return { ok: true };
  }
  if (req.adminSecondFactor?.kind === 'mfa') {
    return { ok: true };
  }
  if (req.adminSecondFactor && req.adminSecondFactor.kind === 'none' && gate?.userId) {
    return verifyAdminSecondFactor(req, gate.userId);
  }
  return { ok: true };
}

async function matchLocalVenueByCity(adm, city) {
  const cleanCity = String(city || '').replace(/[%_,()'"\\]/g, '').trim().slice(0, 60);
  if (!cleanCity) return null;
  const { data, error } = await adm
    .from('poker_venues')
    .select('name, slug, city, state')
    .eq('is_active', true)
    .ilike('city', `%${cleanCity}%`)
    .limit(1);
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return data[0];
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'GET, POST, PATCH');

  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

  try {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    const srKey = (
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      ''
    ).trim();
    if (!url || !anonKey || !srKey) {
      return res.status(500).json({ error: 'Server Misconfigured (Missing Supabase Env)' });
    }

    const gate = await verifyAdmin(req, url, anonKey, srKey);
    if (!gate.ok) {
      return res.status(gate.status).json({ error: gate.error });
    }

    const adm = createClient(url, srKey, { auth: { persistSession: false } });

    // ── GET: CSV / JSON Segmented Exports OR Dashboard Listing & Cohort Telemetry ──
    if (req.method === 'GET') {
      if (req.query.export === 'csv' || req.query.export === 'json') {
        return await exportSegmentedGrowthCrm(
          adm,
          res,
          req.query.export,
          req.query.segment || req.query.vertical || 'all'
        );
      }

      if (req.query.export === 'captured_csv') {
        return await exportCapturedLeadsCsv(adm, res, req.query.vertical || '');
      }

      if (req.query.export === 'lookalike_csv') {
        let csvQuery = adm
          .from('growth_captured_leads')
          .select('email, phone_e164, city, state, vertical, role_type, step_completed, tool_config')
          .order('created_at', { ascending: false })
          .limit(5000);

        const requestedCsvVertical = req.query.vertical
          ? resolveValidVertical(req.query.vertical)
          : { ok: false, vertical: null };
        if (requestedCsvVertical.ok && req.query.vertical) {
          csvQuery = csvQuery.eq('vertical', toDbGrowthVertical(requestedCsvVertical.vertical));
        }

        const { data: rows, error: csvErr } = await csvQuery;
        if (csvErr) {
          return res.status(500).json({ error: 'Failed To Export Lookalike Audience CSV.' });
        }

        const csvLines = [
          'email_sha256,phone_sha256,city_sha256,state_sha256,vertical,role_type,step_completed',
        ];
        for (const rawRow of rows || []) {
          const r = projectCapturedLeadRow(rawRow);
          if (
            requestedCsvVertical.ok &&
            req.query.vertical &&
            r.vertical !== requestedCsvVertical.vertical
          ) {
            continue;
          }
          const eHash = hashEmailLookalike(r.email);
          const pHash = hashPhoneLookalike(r.phone_e164);
          if (!eHash && !pHash) continue;
          const cHash = hashGeoTokenLookalike(r.city);
          const sHash = hashGeoTokenLookalike(r.state);
          const vert = csvSafeEnum(r.vertical, 'home_games');
          const role = csvSafeEnum(r.role_type, 'player');
          const step = Number(r.step_completed) === 2 ? '2' : '1';
          csvLines.push(`${eHash},${pHash},${cHash},${sHash},${vert},${role},${step}`);
        }

        const vertSuffix =
          req.query.vertical && resolveValidVertical(req.query.vertical).ok
            ? `-${resolveValidVertical(req.query.vertical).vertical}`
            : '';
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="smarter-poker-lookalike-seed${vertSuffix}.csv"`
        );
        return res.status(200).send(`${csvLines.join('\n')}\n`);
      }

      const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 150));
      let q = adm
        .from('growth_social_leads')
        .select('*')
        .order('whale_score', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(limit);

      let filterLogicalVert = null;
      if (req.query.vertical) {
        const resolvedFilterVert = resolveValidVertical(req.query.vertical);
        if (resolvedFilterVert.ok) {
          filterLogicalVert = resolvedFilterVert.vertical;
          q = q.eq('vertical', toDbGrowthVertical(resolvedFilterVert.vertical));
        }
      }
      if (req.query.status && ALLOWED_LEAD_STATUSES.includes(req.query.status)) {
        q = q.eq('status', req.query.status);
      } else if (req.query.includeSuppressed !== '1') {
        q = q.neq('status', 'suppressed');
      }
      let filterLogicalPlatform = null;
      if (req.query.platform && ALLOWED_PLATFORMS.includes(req.query.platform)) {
        filterLogicalPlatform = req.query.platform;
        q = q.eq('platform', toDbSocialPlatform(req.query.platform));
      }
      if (req.query.language && ALLOWED_LANGUAGES.includes(req.query.language)) {
        q = q.eq('language', req.query.language);
      }
      if (req.query.anniversaryOnly === '1') {
        q = q.not('next_anniversary_remind_at', 'is', null);
      }

      const since24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

      const venuesPromise = Promise.resolve(
        adm
          .from('poker_venues')
          .select('id, name, slug, city, state, is_claimed, commander_enabled, last_scraped_at, last_verified_at, venue_type')
          .eq('is_active', true)
          .or('is_claimed.is.null,is_claimed.eq.false')
          .limit(60)
      ).catch(() => ({ data: [], error: null }));

      const creatorCardsPromise = Promise.resolve(
        adm
          .from('growth_dealer_ambassadors')
          .select(
            'id, dealer_code, user_id, display_name, home_city, home_state, referred_hosts_count, referred_players_count, referred_clubs_count, created_at, updated_at'
          )
          .like('dealer_code', 'CREATOR-%')
          .order('referred_players_count', { ascending: false })
          .limit(50)
      ).catch(() => ({ data: [], error: null }));

      const suppressionsCountPromise = Promise.resolve(
        adm.from('growth_suppressions').select('id', { count: 'exact', head: true })
      ).catch(() => ({ count: 0, error: null }));

      const dmFailCountPromise = Promise.resolve(
        adm
          .from('growth_comment_dm_receipts')
          .select('comment_id', { count: 'exact', head: true })
          .eq('dm_status', 'failed')
          .gte('created_at', since24hIso)
      ).catch(() => ({ count: 0, error: null }));

      const captures24hPromise = Promise.resolve(
        adm
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', since24hIso)
      ).catch(() => ({ count: 0, error: null }));

      const receipts24hPromise = Promise.resolve(
        adm
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .gte('receipt_sent_at', since24hIso)
      ).catch(() => ({ count: 0, error: null }));

      const social24hPromise = Promise.resolve(
        adm
          .from('growth_social_leads')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', since24hIso)
      ).catch(() => ({ count: 0, error: null }));

      const roiAggregatePromise = Promise.resolve(
        adm
          .from('growth_captured_leads')
          .select(
            'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, step_completed, parent_table_code, converted_user_id, utm_source, utm_campaign, utm_content, source_ref_code, dealer_referral_code, triage_status, whale_score, tool_config, created_at'
          )
          .order('created_at', { ascending: false })
          .limit(2000)
      ).catch(() => ({ data: null, error: null }));

      const commentDmReceiptsPromise = Promise.resolve(
        adm
          .from('growth_comment_dm_receipts')
          .select('ref_code, keyword_matched, vertical, dm_status')
          .order('created_at', { ascending: false })
          .limit(1000)
      ).catch(() => ({ data: [], error: null }));

      const cronHealthPromise = Promise.resolve(
        adm
          .from('cron_health_log')
          .select('cron_name, last_run_at, last_status, last_duration_ms, error_message, metadata')
          // in-list: bounded 4 growth cron job names
          .in('cron_name', [...GROWTH_CRON_JOB_NAMES])
          .limit(10)
      ).catch(() => ({ data: [], error: null }));

      const b2bOpportunitiesPromise = synthesizeFirstPartyB2BOpportunities(adm, { limit: 15 }).catch(
        () => []
      );

      const unifiedB2BPipelinePromise = loadUnifiedFirstPartyB2BPipeline(adm, {
        limitPerTable: 25,
      }).catch(() => ({
        commanderLeads: [],
        onboardingLeads: [],
        dealerMarketplace: [],
        equipmentRentals: [],
        homeGroups: [],
        activeVendorRfps: [],
        vendorRfps: [],
        counts: {
          commanderLeads: 0,
          onboardingLeads: 0,
          dealerMarketplace: 0,
          equipmentRentals: 0,
          homeGroups: 0,
          activeVendorRfps: 0,
        },
        totalCount: 0,
      }));

      const marketIndexPromise = loadGroupedMarketVenuesIndex(adm);
      const unclaimedCharitiesPromise = Promise.resolve(
        adm
          .from('growth_charity_events')
          .select('id, listing_origin')
          .eq('is_public', true)
          .eq('listing_origin', 'public_unclaimed')
          .limit(500)
      ).catch(() => ({ data: [], error: null }));
      const liveClocksStatsPromise = Promise.resolve(
        adm
          .from('growth_live_clocks')
          .select('table_code, vertical, qr_scans_count, listing_origin, is_public_league')
          .limit(1000)
      ).catch(() => ({ data: [], error: null }));

      const [
        { data: socialLeads, error: slErr },
        { data: capturedLeads, error: clErr },
        { data: venueDemand, error: vdErr },
        venuesRes,
        creatorCardsRes,
        suppressionsCountRes,
        dmFailCountRes,
        captures24hRes,
        receipts24hRes,
        social24hRes,
        roiAggregateRes,
        commentDmReceiptsRes,
        cronHealthRes,
        b2bOpportunities,
        unifiedB2BPipeline,
        marketVenuesIndex,
        unclaimedCharitiesRes,
        liveClocksStatsRes,
        demoRequests,
      ] = await Promise.all([
        q,
        adm
          .from('growth_captured_leads')
          .select(
            'id, table_code, vertical, role_type, language, email, phone_e164, contact_key, display_name, organization_name, city, state, expected_players, table_count, step_completed, step1_recovery_sent_at, vendor_rfp_requested, vendor_rfp_matched_at, source_ref_code, parent_table_code, invite_count, converted_user_id, converted_at, seat_status, dealer_referral_code, recurrence_rule, max_seats, utm_source, utm_medium, utm_campaign, utm_content, receipt_sent_at, triage_status, whale_score, tool_config, created_at'
          )
          .order('created_at', { ascending: false })
          .limit(250),
        adm
          .from('growth_venue_demand')
          .select('venue_key, venue_slug, venue_name, city, state, player_request_count, claim_alert_ready, stale_days, orphan_reason, last_requested_at')
          .order('player_request_count', { ascending: false })
          .limit(60),
        venuesPromise,
        creatorCardsPromise,
        suppressionsCountPromise,
        dmFailCountPromise,
        captures24hPromise,
        receipts24hPromise,
        social24hPromise,
        roiAggregatePromise,
        commentDmReceiptsPromise,
        cronHealthPromise,
        b2bOpportunitiesPromise,
        unifiedB2BPipelinePromise,
        marketIndexPromise,
        unclaimedCharitiesPromise,
        liveClocksStatsPromise,
        loadCommanderDemoReport(adm),
      ]);

      if (slErr || clErr || vdErr) {
        return res.status(500).json({
          error: slErr?.message || clErr?.message || vdErr?.message || 'Failed To Load Growth Leads.',
        });
      }

      const leads = (Array.isArray(socialLeads) ? socialLeads : [])
        .map(projectSocialLeadRow)
        .filter((r) => (!filterLogicalVert || r.vertical === filterLogicalVert))
        .filter((r) => (!filterLogicalPlatform || r.platform === filterLogicalPlatform))
        .map((r) => enrichRowWithLocalMarketProof(r, marketVenuesIndex));
      const captured = (Array.isArray(capturedLeads) ? capturedLeads : [])
        .map(projectCapturedLeadRow)
        .map((r) => enrichRowWithLocalMarketProof(r, marketVenuesIndex));
      const demand = Array.isArray(venueDemand) ? venueDemand : [];
      const rawVenues = !venuesRes?.error && Array.isArray(venuesRes?.data) ? venuesRes.data : [];
      const rawCreatorCards =
        !creatorCardsRes?.error && Array.isArray(creatorCardsRes?.data) ? creatorCardsRes.data : [];

      const byPlatform = {};
      const byVertical = {};
      const cohortByVertical = {};

      const ensureVertBucket = (vert) => {
        if (!byVertical[vert]) {
          byVertical[vert] = { socialFound: 0, socialCaptured: 0, funnelCaptures: 0, qrTableScans: 0 };
        }
        if (!cohortByVertical[vert]) {
          cohortByVertical[vert] = {
            socialFound: 0,
            socialMessaged: 0,
            socialClicked: 0,
            socialCaptured: 0,
            socialConverted: 0,
            capturedStep1: 0,
            capturedStep2: 0,
            totalTableScans: 0,
            hostCount: 0,
            convertedUsersCount: 0,
          };
        }
      };

      for (const v of ALLOWED_VERTICALS) {
        ensureVertBucket(v);
      }

      let socialMessaged = 0;
      let socialClicked = 0;
      let socialCaptured = 0;
      let socialConverted = 0;

      for (const row of leads) {
        if (!byPlatform[row.platform]) {
          byPlatform[row.platform] = { found: 0, messaged: 0, captured: 0, converted: 0 };
        }
        ensureVertBucket(row.vertical);

        byPlatform[row.platform].found += 1;
        byVertical[row.vertical].socialFound += 1;
        cohortByVertical[row.vertical].socialFound += 1;

        if (['messaged', 'clicked', 'captured', 'converted'].includes(row.status) || row.messaged_at) {
          byPlatform[row.platform].messaged += 1;
          socialMessaged += 1;
          cohortByVertical[row.vertical].socialMessaged += 1;
        }
        if (['clicked', 'captured', 'converted'].includes(row.status) || row.clicked_at) {
          socialClicked += 1;
          cohortByVertical[row.vertical].socialClicked += 1;
        }
        if (['captured', 'converted'].includes(row.status)) {
          byPlatform[row.platform].captured += 1;
          byVertical[row.vertical].socialCaptured += 1;
          socialCaptured += 1;
          cohortByVertical[row.vertical].socialCaptured += 1;
        }
        if (row.status === 'converted') {
          byPlatform[row.platform].converted += 1;
          socialConverted += 1;
          cohortByVertical[row.vertical].socialConverted += 1;
        }
      }

      let qrViralCaptures = 0;
      let capturedStep1 = 0;
      let capturedStep2 = 0;
      let hostCount = 0;
      let convertedUsersCount = 0;

      for (const c of captured) {
        ensureVertBucket(c.vertical);
        byVertical[c.vertical].funnelCaptures += 1;
        capturedStep1 += 1;
        cohortByVertical[c.vertical].capturedStep1 += 1;

        if (Number(c.step_completed) === 2) {
          capturedStep2 += 1;
          cohortByVertical[c.vertical].capturedStep2 += 1;
        }
        if (c.parent_table_code) {
          byVertical[c.vertical].qrTableScans += 1;
          cohortByVertical[c.vertical].totalTableScans += 1;
          qrViralCaptures += 1;
        }
        if (!c.parent_table_code || HOST_ROLES.has(c.role_type)) {
          hostCount += 1;
          cohortByVertical[c.vertical].hostCount += 1;
        }
        if (c.converted_user_id) {
          convertedUsersCount += 1;
          cohortByVertical[c.vertical].convertedUsersCount += 1;
        }
      }

      const viralKFactor = hostCount > 0 ? Number((qrViralCaptures / hostCount).toFixed(2)) : 0;
      const orphanedVenues = buildOrphanedVenues(rawVenues, demand);
      const webhookHealth = buildWebhookHealth(process.env);
      const webhookDiagnostics = buildWebhookDiagnostics(process.env);
      const roiSourceRows =
        !roiAggregateRes?.error && Array.isArray(roiAggregateRes?.data)
          ? roiAggregateRes.data
          : captured;
      const roiLeaderboard = buildClosedLoopRoiLeaderboard(roiSourceRows);
      const duplicateGroups = computeDuplicateLeadGroups(captured);
      const commentDmReceipts =
        !commentDmReceiptsRes?.error && Array.isArray(commentDmReceiptsRes?.data)
          ? commentDmReceiptsRes.data
          : [];
      const reelKeywordVelocity = buildReelKeywordVelocityMatrix({
        capturedRows: roiSourceRows,
        socialLeads: leads,
        commentDmReceipts,
      });
      const attributionMatrix = buildAttributionMatrix(roiSourceRows);

      const slaCandidateMap = new Map();
      for (const r of [...captured, ...roiSourceRows]) {
        if (r?.id && !slaCandidateMap.has(r.id)) slaCandidateMap.set(r.id, r);
      }
      const slaEscalations = computeWhaleSlaEscalations([...slaCandidateMap.values()], {
        nowMs: Date.now(),
        ownerUserId: OWNER_USER_ID,
      });

      const rawCronRows =
        !cronHealthRes?.error && Array.isArray(cronHealthRes?.data) ? cronHealthRes.data : [];
      const cronRowByName = new Map();
      for (const cRow of rawCronRows) {
        if (cRow?.cron_name) cronRowByName.set(String(cRow.cron_name), cRow);
      }
      const cronHealth = GROWTH_CRON_JOB_NAMES.map((cronName) => {
        const row = cronRowByName.get(cronName) || null;
        const isHealthy = row?.last_status === 'success';
        return {
          cronName,
          jobName: cronName,
          key: cronName,
          ok: Boolean(row && isHealthy),
          ready: Boolean(row && isHealthy),
          lastRunAt: row?.last_run_at || null,
          lastStatus: row?.last_status || 'no_telemetry',
          status: row?.last_status || null,
          lastDurationMs: row?.last_duration_ms ?? null,
          errorMessage: row?.error_message || null,
          metadata: row?.metadata || null,
        };
      });
      const cronHealthByJob = Object.fromEntries(cronHealth.map((item) => [item.cronName, item]));
      const harvesterCronRow = cronRowByName.get('growth-lead-harvester') || null;
      const harvesterMeta =
        harvesterCronRow?.metadata && typeof harvesterCronRow.metadata === 'object'
          ? harvesterCronRow.metadata
          : null;
      const social24hBySource = {
        app_store: 0,
        stackexchange: 0,
        hackernews: 0,
        rss_feed: 0,
        reddit: 0,
        google_news: 0,
        bing_news: 0,
        youtube_creators: 0,
      };
      for (const l of leads) {
        if (!l?.created_at || l.created_at < since24hIso) continue;
        if (l.platform === 'google_news') social24hBySource.google_news += 1;
        else if (l.platform === 'bing_news') social24hBySource.bing_news += 1;
        else if (l.platform === 'youtube' && l.source_kind === 'streamer_directory') {
          social24hBySource.youtube_creators += 1;
        } else if (l.source_kind === 'rss_feed') social24hBySource.rss_feed += 1;
        else if (l.platform === 'app_store') social24hBySource.app_store += 1;
        else if (l.platform === 'stackexchange') social24hBySource.stackexchange += 1;
        else if (l.platform === 'hackernews') social24hBySource.hackernews += 1;
        else if (l.platform === 'reddit') social24hBySource.reddit += 1;
      }
      const rawSourceMeta =
        harvesterMeta?.sourceTelemetry && typeof harvesterMeta.sourceTelemetry === 'object'
          ? harvesterMeta.sourceTelemetry
          : null;
      const enrichedSources = {};
      for (const srcKey of [
        'app_store',
        'stackexchange',
        'hackernews',
        'rss_feed',
        'reddit',
        'google_news',
        'bing_news',
        'youtube_creators',
      ]) {
        const prev = rawSourceMeta?.[srcKey] && typeof rawSourceMeta[srcKey] === 'object'
          ? rawSourceMeta[srcKey]
          : {};
        const count24h = Math.max(Number(prev.accepted || 0), social24hBySource[srcKey] || 0);
        enrichedSources[srcKey] = {
          fetched: Number(prev.fetched || 0),
          accepted: Number(prev.accepted || 0),
          count24h,
          yield24h: count24h,
          count: count24h,
          httpStatus: prev.httpStatus ?? null,
          status: prev.status || (harvesterCronRow ? 'ok' : 'no_telemetry'),
          error: prev.error || null,
          durationMs: Number(prev.durationMs || 0),
          zeroYieldAnomaly: Boolean(prev.zeroYieldAnomaly),
          lastSuccessAt:
            prev.lastSuccessAt ||
            (prev.status === 'ok' ? harvesterMeta?.recordedAt || harvesterCronRow?.last_run_at : null) ||
            null,
        };
      }
      const harvesterTelemetry = {
        recordedAt: harvesterMeta?.recordedAt || harvesterCronRow?.last_run_at || null,
        harvestedCount: Number(harvesterMeta?.harvestedCount ?? 0),
        upsertedCount: Number(harvesterMeta?.upsertedCount ?? 0),
        zeroYieldCanary: Boolean(harvesterMeta?.zeroYieldCanary),
        sourceTelemetry: rawSourceMeta || enrichedSources,
        sources: enrichedSources,
      };

      // Merge authenticated creator cards + unauthenticated creator funnel captures
      const creatorByCode = new Map();
      for (const card of rawCreatorCards) {
        creatorByCode.set(card.dealer_code, {
          id: card.id,
          creator_code: card.dealer_code,
          user_id: card.user_id,
          lead_id: null,
          display_name: card.display_name,
          channel_handle: null,
          channel_url: null,
          primary_platform: 'youtube',
          audience_size_bucket: null,
          table_code: null,
          referred_hosts_count: Number(card.referred_hosts_count || 0),
          referred_players_count: Number(card.referred_players_count || 0),
          referred_clubs_count: Number(card.referred_clubs_count || 0),
          created_at: card.created_at,
          updated_at: card.updated_at || card.created_at,
        });
      }
      for (const c of captured) {
        if (c.vertical !== 'creators' && !c.creator_referral_code) continue;
        const code = c.creator_referral_code;
        if (!code) continue;
        const tc = c.tool_config && typeof c.tool_config === 'object' ? c.tool_config : {};
        const existing = creatorByCode.get(code);
        if (existing) {
          existing.lead_id = existing.lead_id || c.id;
          existing.table_code = existing.table_code || c.table_code;
          existing.channel_handle = existing.channel_handle || tc.channelHandle || null;
          existing.channel_url = existing.channel_url || tc.channelUrl || null;
          existing.primary_platform = tc.primaryPlatform || existing.primary_platform;
          existing.audience_size_bucket = existing.audience_size_bucket || tc.audienceSizeBucket || null;
        } else if (c.vertical === 'creators') {
          creatorByCode.set(code, {
            id: c.id,
            creator_code: code,
            user_id: c.converted_user_id || null,
            lead_id: c.id,
            display_name: c.display_name || c.organization_name || 'Creator Partner',
            channel_handle: tc.channelHandle || null,
            channel_url: tc.channelUrl || null,
            primary_platform: tc.primaryPlatform || 'youtube',
            audience_size_bucket: tc.audienceSizeBucket || null,
            table_code: c.table_code,
            referred_hosts_count: 0,
            referred_players_count: Number(c.invite_count || 0),
            referred_clubs_count: 0,
            created_at: c.created_at,
            updated_at: c.created_at,
          });
        }
      }
      const creatorPartners = [...creatorByCode.values()].slice(0, 50);

      const fallbackCaptures24h = captured.filter((c) => c.created_at && c.created_at >= since24hIso).length;
      const fallbackReceipts24h = captured.filter(
        (c) => c.receipt_sent_at && c.receipt_sent_at >= since24hIso
      ).length;
      const fallbackSocial24h = leads.filter((l) => l.created_at && l.created_at >= since24hIso).length;

      const capturedLast24h =
        !captures24hRes?.error && Number.isFinite(Number(captures24hRes?.count))
          ? Math.max(fallbackCaptures24h, Number(captures24hRes.count))
          : fallbackCaptures24h;
      const receiptsDeliveredLast24h =
        !receipts24hRes?.error && Number.isFinite(Number(receipts24hRes?.count))
          ? Math.max(fallbackReceipts24h, Number(receipts24hRes.count))
          : fallbackReceipts24h;
      const socialHarvestedLast24h =
        !social24hRes?.error && Number.isFinite(Number(social24hRes?.count))
          ? Math.max(fallbackSocial24h, Number(social24hRes.count))
          : fallbackSocial24h;
      const suppressionsTotal = Number(suppressionsCountRes?.count || 0);
      const dmFailuresLast24h = Number(dmFailCountRes?.count || 0);
      const creatorPartnersTotal = creatorPartners.length;
      const metaWebhookReady = Boolean(webhookHealth.metaCommentToDm);
      const twilioReady = Boolean(webhookHealth.twilioInboundScanToText);
      const resendReady = Boolean(webhookHealth.resendCaptureReceipts);
      const vapidReady = Boolean(webhookHealth.vapidConfigured);

      const pipelineHealth = {
        captures24h: capturedLast24h,
        capturedLast24h,
        receiptDeliveries24h: receiptsDeliveredLast24h,
        receiptsDeliveredLast24h,
        suppressionsCount: suppressionsTotal,
        suppressionsTotal,
        socialLeadsHarvested24h: socialHarvestedLast24h,
        socialHarvestedLast24h,
        dmFailures24h: dmFailuresLast24h,
        dmFailuresLast24h,
        creatorPartnersCount: creatorPartnersTotal,
        creatorPartnersTotal,
        webhookReady: metaWebhookReady,
        metaWebhookReady,
        twilioReady,
        resendReady,
        vapidReady,
      };

      // Phase 11 #20: Cohort Attribution Matrix (per-vertical & per-platform end-to-end funnel counts)
      const unclaimedCharityList =
        !unclaimedCharitiesRes?.error && Array.isArray(unclaimedCharitiesRes?.data)
          ? unclaimedCharitiesRes.data
          : [];
      const liveClockStatsList =
        !liveClocksStatsRes?.error && Array.isArray(liveClocksStatsRes?.data)
          ? liveClocksStatsRes.data
          : [];

      const unclaimedByVert = {};
      unclaimedByVert.charities = unclaimedCharityList.length;
      const clockQrScansByVert = {};
      let unclaimedLeaguesCount = 0;
      for (const ck of liveClockStatsList) {
        if (!ck || typeof ck !== 'object') continue;
        const v = ck.vertical || 'home_games';
        clockQrScansByVert[v] =
          (clockQrScansByVert[v] || 0) + Math.max(0, Number(ck.qr_scans_count || 0));
        if (ck.is_public_league === true && ck.listing_origin === 'public_unclaimed') {
          unclaimedLeaguesCount += 1;
          unclaimedByVert[v] = (unclaimedByVert[v] || 0) + 1;
        }
      }

      const socialRefMap = new Map();
      for (const l of leads) {
        if (l?.ref_code) socialRefMap.set(String(l.ref_code), l);
      }

      const cohortAttributionByVertical = {};
      for (const v of ALLOWED_VERTICALS) {
        const cv = cohortByVertical[v] || {};
        cohortAttributionByVertical[v] = {
          harvested: Number(cv.socialFound || 0),
          outreached: Number(cv.socialMessaged || 0),
          step1Captured: Number(cv.capturedStep1 || 0),
          step2Completed: Number(cv.capturedStep2 || 0),
          totalQrScans: Math.max(Number(cv.totalTableScans || 0), Number(clockQrScansByVert[v] || 0)),
          convertedUsers: Number(cv.convertedUsersCount || 0),
          unclaimedPublicListings: Number(unclaimedByVert[v] || 0),
        };
      }

      const cohortAttributionByPlatform = {};
      for (const [plat, pStats] of Object.entries(byPlatform)) {
        cohortAttributionByPlatform[plat] = {
          harvested: Number(pStats.found || 0),
          outreached: Number(pStats.messaged || 0),
          step1Captured: Number(pStats.captured || 0),
          step2Completed: 0,
          totalQrScans: 0,
          convertedUsers: Number(pStats.converted || 0),
          unclaimedPublicListings: 0,
        };
      }
      for (const rawCap of roiSourceRows) {
        if (!rawCap || typeof rawCap !== 'object') continue;
        const c = rawCap.b2b_domain_tier ? rawCap : projectCapturedLeadRow(rawCap);
        const linkedSocial = c.source_ref_code ? socialRefMap.get(String(c.source_ref_code)) : null;
        const rawUtmPlat = String(c.utm_source || '').trim().toLowerCase();
        const platKey =
          linkedSocial?.platform ||
          (rawUtmPlat.startsWith('meta') ? 'facebook' : rawUtmPlat) ||
          'organic_direct';
        if (!cohortAttributionByPlatform[platKey]) {
          cohortAttributionByPlatform[platKey] = {
            harvested: 0,
            outreached: 0,
            step1Captured: 0,
            step2Completed: 0,
            totalQrScans: 0,
            convertedUsers: 0,
            unclaimedPublicListings: 0,
          };
        }
        const pb = cohortAttributionByPlatform[platKey];
        if (!linkedSocial) pb.step1Captured += 1;
        if (Number(c.step_completed) >= 2) pb.step2Completed += 1;
        if (c.parent_table_code) pb.totalQrScans += 1;
        if (c.converted_user_id && !linkedSocial) pb.convertedUsers += 1;
      }

      const totalClockScansSum = Object.values(clockQrScansByVert).reduce((a, b) => a + b, 0);
      const cohortAttribution = {
        totals: {
          harvested: leads.length,
          outreached: socialMessaged,
          step1Captured: capturedStep1,
          step2Completed: capturedStep2,
          totalQrScans: Math.max(qrViralCaptures, totalClockScansSum),
          convertedUsers: convertedUsersCount,
          unclaimedPublicListings: unclaimedCharityList.length + unclaimedLeaguesCount,
        },
        byVertical: cohortAttributionByVertical,
        byPlatform: cohortAttributionByPlatform,
      };

      // Phase 12, Phase 13, Phase 18 & Phase 19: Load Autonomous Scraper, Auto-Outreach, Deliverability Circuit, Rollups, Playbooks & MRR Attribution
      const [autoOutreachPipeline, rollupVenuesRes] = await Promise.all([
        loadAutonomousOutreachPipelineSummary(adm, {
          verticalFilter: filterLogicalVert || '',
        }),
        Promise.resolve(
          adm
            .from('poker_venues')
            .select(
              'id, name, city, state, email, phone, website, is_active, is_suppressed, venue_type, poker_tables'
            )
            .eq('is_active', true)
            .neq('id', 1996)
            .limit(1500)
        ).catch(() => ({ data: [], error: null })),
      ]);

      const allOutreachItems = Array.isArray(autoOutreachPipeline.allItems)
        ? autoOutreachPipeline.allItems
        : autoOutreachPipeline.items || [];
      const allRollupVenues =
        !rollupVenuesRes?.error && Array.isArray(rollupVenuesRes?.data)
          ? rollupVenuesRes.data
          : rawVenues;

      const bucketSourceRows =
        Array.isArray(roiSourceRows) && roiSourceRows.length > 0 ? roiSourceRows : captured;
      let inboundHumanCount = 0;
      let scrapedContactCount = 0;
      for (const row of bucketSourceRows) {
        if (!row || typeof row !== 'object') continue;
        if (row.merged_into_lead_id || row.tool_config?.mergedIntoLeadId) continue;
        if (row.is_synthetic_probe === true || row.tool_config?.isSyntheticProbe === true) continue;
        if (isAutonomousScraperCapturedRow(row)) {
          scrapedContactCount += 1;
        } else {
          inboundHumanCount += 1;
        }
      }

      const operatorRollups = buildMultiVenueOperatorRollups({
        queueRows: allOutreachItems,
        venueRows: allRollupVenues,
      });
      const nonEmailVenuePlaybooks = buildNonEmailVenuePlaybooks(
        autoOutreachPipeline.multiChannelRooms?.allItems ||
          autoOutreachPipeline.multiChannelRooms?.items ||
          []
      );
      const mrrAttribution = await computeClosedLoopMrrAttribution(adm, {
        outreachRows: allOutreachItems,
        capturedRows: bucketSourceRows,
      });

      const multiChannelBuckets = splitMultiChannelNoEmailBuckets(
        autoOutreachPipeline.multiChannelRooms?.items || [],
        autoOutreachPipeline.items || []
      );
      const deliverabilityCircuit = {
        ...autoOutreachPipeline.deliverabilityCircuit,
        statusLabel: mapDeliverabilityCircuitStatusLabel(
          autoOutreachPipeline.deliverabilityCircuit?.state
        ),
      };
      autoOutreachPipeline.deliverabilityCircuit = deliverabilityCircuit;
      autoOutreachPipeline.phoneOnlyRooms = multiChannelBuckets.phoneOnlyRooms;
      autoOutreachPipeline.trappedFbFormVenues = multiChannelBuckets.trappedFbFormVenues;

      const autonomousPipeline = {
        enabled: autoOutreachPipeline.stats.enabled,
        totalQueuedOrSent: autoOutreachPipeline.items.length,
        queuedCount: autoOutreachPipeline.stats.queuedCount,
        touch1SentCount: autoOutreachPipeline.stats.touch1SentCount,
        touch2SentCount: autoOutreachPipeline.stats.touch2SentCount,
        clickedCount: autoOutreachPipeline.stats.humanClickedRowsCount,
        repliedCount: autoOutreachPipeline.stats.repliedCount,
        venuesCrawledCount: autoOutreachPipeline.stats.venuesCrawledCount,
        venuesWithEmailCount: autoOutreachPipeline.stats.venuesWithEmailCount,
        recentItems: autoOutreachPipeline.items.slice(0, 25),
      };

      return res.status(200).json({
        ok: true,
        leads,
        capturedLeads: captured,
        inboundHumanCount,
        scrapedContactCount,
        operatorRollups,
        nonEmailVenuePlaybooks,
        mrrAttribution,
        demoRequests,
        duplicateGroups,
        venueDemand: demand,
        orphanedVenues,
        b2bOpportunities,
        unifiedB2BPipeline,
        autonomousPipeline,
        autoOutreachPipeline,
        autoOutreach: autoOutreachPipeline,
        deliverabilityCircuit,
        phoneOnlyRooms: multiChannelBuckets.phoneOnlyRooms,
        trappedFbFormVenues: multiChannelBuckets.trappedFbFormVenues,
        phoneOnlyRoomsCount: multiChannelBuckets.phoneOnlyRooms.totalCount,
        trappedFbFormVenuesCount: multiChannelBuckets.trappedFbFormVenues.totalCount,
        cronHealth,
        cronHealthByJob,
        harvesterTelemetry,
        attributionMatrix,
        cohortAttribution,
        slaEscalations,
        webhookHealth,
        webhookDiagnostics,
        roiLeaderboard,
        reelKeywordVelocity,
        pipelineHealth,
        creatorPartners,
        cohortTelemetry: {
          socialFound: leads.length,
          socialMessaged,
          socialClicked,
          socialCaptured,
          socialConverted,
          capturedStep1,
          capturedStep2,
          totalTableScans: qrViralCaptures,
          hostCount,
          viralKFactor,
          convertedUsersCount,
          byVertical: cohortByVertical,
        },
        analytics: {
          totalSocialLeads: leads.length,
          totalFunnelCaptures: captured.length,
          inboundHumanCount,
          scrapedContactCount,
          qrViralCaptures,
          claimAlertsReady: demand.filter((d) => d.claim_alert_ready).length,
          byPlatform,
          byVertical,
        },
        generatedAt: new Date().toISOString(),
      });
    }

    // ── POST: Diagnostics Simulator, CSV Export, Owner Outreach Approval, Duplicate Coalescing, Lead Triage, Or Batch Ingest ──
    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};

      if (body.action === 'approve_outreach_lead') {
        const mfaGate = await ensureWriteSecondFactor(req, gate);
        if (!mfaGate.ok) {
          return res
            .status(mfaGate.status || 403)
            .json(mfaGate.body || { error: 'Second Factor Required.' });
        }
        const targetId = String(body.id || body.queueId || '').trim();
        if (!targetId || !/^[a-zA-Z0-9_-]{2,80}$/.test(targetId)) {
          return res.status(400).json({ error: 'Valid Outreach Queue Lead ID Is Required.' });
        }

        const { data: qRows, error: qErr } = await adm
          .from('growth_auto_outreach_queue')
          .select('*')
          .eq('id', targetId)
          .limit(1);
        if (qErr) {
          return res.status(500).json({ error: 'Failed To Load Outreach Queue Lead.' });
        }
        const qRow = Array.isArray(qRows) ? qRows[0] || null : qRows || null;
        if (!qRow) {
          return res.status(404).json({ error: 'Outreach Queue Lead Not Found.' });
        }

        const cleanEmail = String(qRow.prospect_email || '').trim().toLowerCase();
        if (!cleanEmail || !cleanEmail.includes('@')) {
          return res.status(400).json({ error: 'Outreach Queue Lead Has No Valid Prospect Email.' });
        }
        if (['unsubscribed', 'bounced'].includes(String(qRow.outreach_status || '').toLowerCase())) {
          return res.status(409).json({
            error: `Cannot Approve Lead In Terminal Status "${qRow.outreach_status}".`,
          });
        }

        const ownerEmails = await resolveOwnerProtectedEmails(adm);
        if (ownerEmails.has(cleanEmail)) {
          return res.status(400).json({ error: 'Owner-Protected Email Cannot Be Approved For Cold Outreach.' });
        }

        const nowDate = new Date();
        const nowIso = nowDate.toISOString();
        const approvedBy = req.adminSecondFactor?.userId || gate.userId || OWNER_USER_ID;
        const cleanWords =
          typeof body.approvalWords === 'string' && body.approvalWords.trim()
            ? body.approvalWords.trim().slice(0, 280)
            : 'Approved by owner in Growth Leads CRM';

        const computed = await computeOutreachTouchFingerprintsForRow(adm, qRow, {
          referenceDate: nowDate,
        });
        const prevMeta =
          qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
            ? qRow.metadata
            : {};
        const ownerApproval = {
          recipient: cleanEmail,
          touches: [1, 2, 3],
          fingerprints: computed.fingerprints,
          at: nowIso,
          words: cleanWords,
          approvedBy,
        };

        const shouldTransitionToQueued =
          (String(qRow.outreach_status || '').toLowerCase() === 'skipped' &&
            String(qRow.last_error || '') === 'owner_approval_required') ||
          String(qRow.last_error || '') === 'owner_approval_required';

        const basePatch = {
          metadata: {
            ...prevMeta,
            subjectVariant: computed.subjectVariant,
            ownerApproval,
          },
          ...(shouldTransitionToQueued
            ? {
                outreach_status:
                  String(qRow.outreach_status || '').toLowerCase() === 'skipped'
                    ? 'queued'
                    : qRow.outreach_status || 'queued',
                last_error: null,
              }
            : {}),
          updated_at: nowIso,
        };

        let updRes = await Promise.resolve(
          adm
            .from('growth_auto_outreach_queue')
            .update({
              ...basePatch,
              ...(computed.subjectVariant ? { subject_variant: computed.subjectVariant } : {}),
            })
            .eq('id', targetId)
            .select('*')
            .limit(1)
        ).catch((e) => ({ error: e }));
        if (updRes?.error) {
          updRes = await adm
            .from('growth_auto_outreach_queue')
            .update(basePatch)
            .eq('id', targetId)
            .select('*')
            .limit(1);
        }
        const updatedItem = Array.isArray(updRes?.data) ? updRes.data[0] : updRes?.data;
        if (updRes?.error || !updatedItem) {
          return res.status(500).json({ error: 'Failed To Persist Owner Outreach Approval.' });
        }

        return res.status(200).json({
          ok: true,
          action: 'approve_outreach_lead',
          id: targetId,
          ownerApproval,
          previews: computed.previews,
          item: updatedItem,
        });
      }

      if (body.action === 'batch_approve_tier_aplus') {
        const mfaGate = await ensureWriteSecondFactor(req, gate);
        if (!mfaGate.ok) {
          return res
            .status(mfaGate.status || 403)
            .json(mfaGate.body || { error: 'Second Factor Required.' });
        }

        const requestedIds = Array.isArray(body.ids)
          ? [
              ...new Set(
                body.ids
                  .map((v) => String(v || '').trim())
                  .filter((v) => /^[a-zA-Z0-9_-]{2,80}$/.test(v))
              ),
            ].slice(0, 50)
          : null;

        let candidateRows = [];
        if (requestedIds && requestedIds.length > 0) {
          const { data: idRows, error: idErr } = await adm
            .from('growth_auto_outreach_queue')
            .select('*')
            // in-list: bounded max 50 explicit queue IDs per batch click
            .in('id', requestedIds);
          if (idErr) {
            return res.status(500).json({ error: 'Failed To Load Requested Outreach Leads.' });
          }
          candidateRows = Array.isArray(idRows) ? idRows : [];
        } else {
          const { data: poolRows, error: poolErr } = await adm
            .from('growth_auto_outreach_queue')
            .select('*')
            // in-list: bounded 2 actionable statuses eligible for A+ batch approval
            .in('outreach_status', ['queued', 'skipped'])
            .limit(200);
          if (poolErr) {
            return res.status(500).json({ error: 'Failed To Load Outreach Approval Queue.' });
          }
          candidateRows = (Array.isArray(poolRows) ? poolRows : []).filter(
            (r) =>
              String(r?.outreach_status || '').toLowerCase() === 'queued' ||
              (String(r?.outreach_status || '').toLowerCase() === 'skipped' &&
                String(r?.last_error || '') === 'owner_approval_required')
          );
        }

        const ownerEmails = await resolveOwnerProtectedEmails(adm);
        const nowDate = new Date();
        const nowIso = nowDate.toISOString();
        const approvedBy = req.adminSecondFactor?.userId || gate.userId || OWNER_USER_ID;
        const cleanWords =
          typeof body.approvalWords === 'string' && body.approvalWords.trim()
            ? body.approvalWords.trim().slice(0, 280)
            : 'Batch-approved Tier A+ canonical domain leads by owner in Growth Leads CRM';

        const approvedIds = [];
        const skippedIds = [];
        const updatedItems = [];

        for (const qRow of candidateRows) {
          if (approvedIds.length >= 50) break;
          if (!qRow?.id) continue;
          const cleanEmail = String(qRow.prospect_email || '').trim().toLowerCase();
          if (
            !cleanEmail ||
            !cleanEmail.includes('@') ||
            ownerEmails.has(cleanEmail) ||
            ['unsubscribed', 'bounced'].includes(String(qRow.outreach_status || '').toLowerCase())
          ) {
            skippedIds.push(qRow.id);
            continue;
          }

          const prevMeta =
            qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
              ? qRow.metadata
              : {};
          const canonicalSite = String(qRow.website_url || '').trim();
          const emailDomainRoot = extractRollupRegistrableDomain(cleanEmail);
          const siteDomainRoot = extractRollupRegistrableDomain(canonicalSite);

          // Hard invariant: Tier A+ strictly requires exact canonical website registrable domain match (NEVER freemail or off-site Tier C)
          if (!emailDomainRoot || !siteDomainRoot || emailDomainRoot !== siteDomainRoot) {
            skippedIds.push(qRow.id);
            continue;
          }

          const storedDomEvidence =
            prevMeta.domEvidence && typeof prevMeta.domEvidence === 'object'
              ? prevMeta.domEvidence
              : null;
          const evaluatedDomEvidence = buildScrapedEmailDomEvidence({
            email: cleanEmail,
            html: storedDomEvidence?.snippet || '',
            sourceUrl: storedDomEvidence?.sourceUrl || qRow.source_url || canonicalSite,
            canonicalWebsite: canonicalSite,
            sourceMethod: prevMeta.extractionMethod || qRow.source_type || 'mailto',
            verifiedAt: storedDomEvidence?.verifiedAt || nowIso,
          });
          const effectiveTier =
            storedDomEvidence?.confidenceTier === 'A+' &&
            evaluatedDomEvidence.confidenceTier !== 'C'
              ? 'A+'
              : evaluatedDomEvidence.confidenceTier;

          if (effectiveTier !== 'A+') {
            skippedIds.push(qRow.id);
            continue;
          }

          const computed = await computeOutreachTouchFingerprintsForRow(adm, qRow, {
            referenceDate: nowDate,
          });
          const ownerApproval = {
            recipient: cleanEmail,
            touches: [1, 2, 3],
            fingerprints: computed.fingerprints,
            at: nowIso,
            words: cleanWords,
            approvedBy,
          };
          const shouldRequeue =
            String(qRow.outreach_status || '').toLowerCase() === 'skipped' &&
            String(qRow.last_error || '') === 'owner_approval_required';

          const basePatch = {
            metadata: {
              ...prevMeta,
              domEvidence: storedDomEvidence?.confidenceTier === 'A+'
                ? storedDomEvidence
                : evaluatedDomEvidence,
              subjectVariant: computed.subjectVariant,
              ownerApproval,
            },
            ...(shouldRequeue || String(qRow.last_error || '') === 'owner_approval_required'
              ? {
                  outreach_status: shouldRequeue ? 'queued' : qRow.outreach_status || 'queued',
                  last_error: null,
                }
              : {}),
            updated_at: nowIso,
          };

          let updRes = await Promise.resolve(
            adm
              .from('growth_auto_outreach_queue')
              .update({
                ...basePatch,
                ...(computed.subjectVariant ? { subject_variant: computed.subjectVariant } : {}),
              })
              .eq('id', qRow.id)
              .select('*')
              .limit(1)
          ).catch((e) => ({ error: e }));
          if (updRes?.error) {
            updRes = await adm
              .from('growth_auto_outreach_queue')
              .update(basePatch)
              .eq('id', qRow.id)
              .select('*')
              .limit(1);
          }
          const updatedItem = Array.isArray(updRes?.data) ? updRes.data[0] : updRes?.data;
          if (!updRes?.error && updatedItem) {
            approvedIds.push(qRow.id);
            updatedItems.push(updatedItem);
          } else {
            skippedIds.push(qRow.id);
          }
        }

        return res.status(200).json({
          ok: true,
          action: 'batch_approve_tier_aplus',
          approvedCount: approvedIds.length,
          skippedNonAPlusCount: skippedIds.length,
          approvedIds,
          skippedIds,
          items: updatedItems,
        });
      }

      if (body.action === 'export_captured_csv') {
        return await exportCapturedLeadsCsv(adm, res, body.vertical || '');
      }

      if (body.action === 'publish_unclaimed_listing') {
        const mfaGate = await ensureWriteSecondFactor(req, gate);
        if (!mfaGate.ok) {
          return res.status(mfaGate.status || 403).json(mfaGate.body || { error: 'Second Factor Required.' });
        }
        const singleId = body.socialLeadId ? String(body.socialLeadId).trim() : null;
        const listIds = Array.isArray(body.socialLeadIds)
          ? body.socialLeadIds
              .map((id) => String(id || '').trim())
              .filter((id) => UUID_RE.test(id))
              .slice(0, 50)
          : [];
        if (singleId && !UUID_RE.test(singleId)) {
          return res.status(400).json({ error: 'Valid socialLeadId UUID Is Required.' });
        }
        if (!singleId && listIds.length === 0 && body.autoSelect !== true) {
          return res.status(400).json({
            error: 'Provide socialLeadId Or socialLeadIds Array To Publish Unclaimed Directory Listings.',
          });
        }
        const promo = await promoteVerifiedPublicEventsFromSocialLeads(adm, {
          socialLeadId: singleId,
          socialLeadIds: listIds,
          limit: Math.max(1, Math.min(30, listIds.length || 6)),
        });
        if (!promo.ok) {
          return res.status(500).json({
            error: promo.error || 'Failed To Publish Unclaimed Directory Listing.',
          });
        }
        return res.status(200).json({
          ok: true,
          action: 'publish_unclaimed_listing',
          ...promo,
        });
      }

      if (body.action === 'send_direct_followup') {
        const mfaGate = await ensureWriteSecondFactor(req, gate);
        if (!mfaGate.ok) {
          return res.status(mfaGate.status || 403).json(mfaGate.body || { error: 'Second Factor Required.' });
        }
        const leadId = String(body.leadId || body.id || '').trim();
        if (!UUID_RE.test(leadId)) {
          return res.status(400).json({ error: 'Valid Captured Lead UUID Is Required.' });
        }
        const adminUserId = req.adminSecondFactor?.userId || gate.userId || 'admin';
        const delivery = await sendDirectGrowthLeadFollowup(adm, {
          leadId,
          channel: body.channel,
          message: body.message,
          subject: body.subject || null,
          adminUserId,
        });
        if (!delivery.ok) {
          return res.status(delivery.status || 500).json({
            error: delivery.error || 'Failed To Deliver Follow-Up.',
            ...(delivery.suppressed ? { suppressed: true } : {}),
          });
        }
        return res.status(200).json({
          ok: true,
          followup: delivery.followup,
          triageStatus: delivery.triageStatus,
          lead: delivery.lead,
        });
      }

      if (body.action === 'trigger_morning_playbook') {
        const dryRun = Boolean(body.dryRun);
        if (!dryRun) {
          const mfaGate = await ensureWriteSecondFactor(req, gate);
          if (!mfaGate.ok) {
            return res.status(mfaGate.status || 403).json(mfaGate.body || { error: 'Second Factor Required.' });
          }
        }
        const result = await runMorningGrowthOutreachPlaybook(adm, {
          dryRun,
          force: true,
        });
        return res.status(result.ok ? 200 : 500).json({
          ...result,
          ok: Boolean(result.ok),
          action: 'trigger_morning_playbook',
          dryRun,
        });
      }

      if (body.action === 'trigger_hourly_harvester') {
        const dryRun = Boolean(body.dryRun);
        if (!dryRun) {
          const mfaGate = await ensureWriteSecondFactor(req, gate);
          if (!mfaGate.ok) {
            return res.status(mfaGate.status || 403).json(mfaGate.body || { error: 'Second Factor Required.' });
          }
        }
        const result = await runHourlyPublicLeadHarvesterAndDigest(adm, {
          dryRun,
          force: true,
        });
        return res.status(result.ok ? 200 : 500).json({
          ...result,
          ok: Boolean(result.ok),
          action: 'trigger_hourly_harvester',
          dryRun,
        });
      }

      if (body.action === 'trigger_autonomous_pipeline') {
        const dryRun = Boolean(body.dryRun);
        if (!dryRun) {
          const mfaGate = await ensureWriteSecondFactor(req, gate);
          if (!mfaGate.ok) {
            return res.status(mfaGate.status || 403).json(mfaGate.body || { error: 'Second Factor Required.' });
          }
        }
        const scrape = await runAutonomousMultiSourceLeadScraper(adm, {
          venueBatchSize: 12,
          socialBatchSize: 10,
          webDiscoveryBatchSize: 5,
          dryRun,
        });
        const outreach = await runAutonomousLeadOutreachAndFollowups(adm, {
          dryRun,
          force: true,
          maxTouch1: 15,
          maxTouch2: 8,
        });
        return res.status(200).json({
          ok: true,
          action: 'trigger_autonomous_pipeline',
          dryRun,
          scrape,
          outreach,
        });
      }

      if (body.action === 'manage_auto_outreach' || body.action === 'update_auto_outreach_item') {
        const mfaGate = await ensureWriteSecondFactor(req, gate);
        if (!mfaGate.ok) {
          return res
            .status(mfaGate.status || 403)
            .json(mfaGate.body || { error: 'Second Factor Required.' });
        }
        const queueId = String(body.queueId || body.id || '').trim();
        if (!UUID_RE.test(queueId)) {
          return res.status(400).json({ error: 'Valid queueId UUID Is Required.' });
        }
        const subAction = String(body.subAction || '').trim().toLowerCase();
        const allowedSubActions = new Set([
          'pause',
          'requeue',
          'rotate_alternate',
          'suppress',
          'queue_referral',
        ]);
        if (!allowedSubActions.has(subAction)) {
          return res.status(400).json({
            error:
              'Valid subAction (pause, requeue, rotate_alternate, suppress, queue_referral) Is Required.',
          });
        }

        let qRow = null;
        try {
          const { data: qRows, error: qErr } = await adm
            .from('growth_auto_outreach_queue')
            .select(
              'id, prospect_email, prospect_name, organization_name, vertical, venue_id, series_id, city, state, website_url, source_url, prebuilt_asset_url, demo_url, alternate_emails, fallback_attempted, captured_lead_id, outreach_status, touch_count, recipient_domain, referred_email, prospect_timezone, metadata'
            )
            .eq('id', queueId)
            .limit(1);
          if (!qErr) {
            qRow = Array.isArray(qRows) ? qRows[0] || null : qRows || null;
          }
        } catch {
          /* fallback below */
        }
        if (!qRow) {
          const { data: qFallback, error: qFbErr } = await adm
            .from('growth_auto_outreach_queue')
            .select(
              'id, prospect_email, prospect_name, organization_name, vertical, venue_id, city, state, website_url, source_url, prebuilt_asset_url, demo_url, captured_lead_id, outreach_status, touch_count, metadata'
            )
            .eq('id', queueId)
            .limit(1);
          if (qFbErr) {
            return res
              .status(500)
              .json({ error: 'Failed To Load Autonomous Outreach Queue Item.' });
          }
          qRow = Array.isArray(qFallback) ? qFallback[0] || null : qFallback || null;
        }
        if (!qRow) {
          return res.status(404).json({ error: 'Autonomous Outreach Queue Item Not Found.' });
        }

        const nowIso = new Date().toISOString();

        if (subAction === 'queue_referral') {
          const referredEmail = String(qRow.referred_email || '')
            .trim()
            .replace(/^mailto:/i, '')
            .toLowerCase();
          if (
            !referredEmail ||
            !/^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{3,120}\.[a-z]{2,12}$/.test(referredEmail)
          ) {
            return res.status(400).json({
              error: 'No Valid Referred Manager Email Is Present On This Outreach Prospect.',
            });
          }
          if (
            /(?:^|[@.])smarter\.poker$/i.test(referredEmail) ||
            isSyntheticOrInternalLeadContact({
              email: referredEmail,
              organizationName: qRow.organization_name,
              ownerUserId: OWNER_USER_ID,
            }) ||
            !isEligibleScrapedOutreachEmail(referredEmail, { sourceMethod: 'mailto' })
          ) {
            return res.status(400).json({
              error:
                'Referred Manager Email Must Be An Attributable Non-Internal Business Contact.',
            });
          }
          const ownerEmails = await resolveOwnerProtectedEmails(adm);
          if (ownerEmails.has(referredEmail)) {
            return res.status(400).json({
              error: 'Owner-Protected Email Cannot Be Enqueued For Cold Outreach.',
            });
          }
          const originEmailDomain = String(qRow.prospect_email || '').includes('@')
            ? String(qRow.prospect_email).trim().toLowerCase().split('@')[1]
            : '';
          const referenceSite =
            qRow.website_url ||
            qRow.source_url ||
            (originEmailDomain ? `https://${originEmailDomain}` : '');
          if (
            referenceSite &&
            !isAttributableOutreachEmail(referredEmail, {
              websiteUrl: referenceSite,
              organizationName: qRow.organization_name || qRow.prospect_name || '',
              sourceMethod: 'mailto',
            })
          ) {
            return res.status(400).json({
              error:
                'Referred Manager Email Is Not Attributable To This Organization Or Business Domain.',
            });
          }

          const { data: supRows, error: supErr } = await adm
            .from('growth_suppressions')
            .select('id')
            .eq('suppression_type', 'email')
            .eq('normalized_value', referredEmail)
            .limit(1);
          if (supErr) {
            return res
              .status(500)
              .json({ error: 'Unable To Verify Do-Not-Contact Suppression List.' });
          }
          if (Array.isArray(supRows) && supRows.length > 0) {
            return res.status(409).json({
              error: 'Referred Manager Email Is On The Do-Not-Contact Suppression List.',
            });
          }

          const freshTrackingToken = `ao_${crypto.randomBytes(16).toString('hex')}`;
          const dedupeKey = `email:${referredEmail}`;
          const recipientDomain = referredEmail.split('@')[1] || null;
          const prevMeta =
            qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
              ? qRow.metadata
              : {};
          const referralPayload = {
            dedupe_key: dedupeKey,
            tracking_token: freshTrackingToken,
            prospect_email: referredEmail,
            prospect_name:
              qRow.organization_name || qRow.prospect_name || 'Referred Poker Room Manager',
            organization_name: qRow.organization_name || qRow.prospect_name || null,
            vertical: qRow.vertical || 'poker_clubs',
            source_type: 'inbound_referral',
            source_url: qRow.website_url || qRow.source_url || null,
            website_url: qRow.website_url || null,
            venue_id: qRow.venue_id ?? null,
            ...(qRow.series_id !== undefined ? { series_id: qRow.series_id } : {}),
            captured_lead_id: qRow.captured_lead_id || null,
            city: qRow.city || null,
            state: qRow.state || null,
            prebuilt_asset_url: qRow.prebuilt_asset_url || null,
            demo_url: qRow.demo_url || 'https://smarter.poker/commander/demo',
            outreach_status: 'queued',
            touch_count: 0,
            next_touch_after: null,
            recipient_domain: recipientDomain,
            ...(qRow.prospect_timezone ? { prospect_timezone: qRow.prospect_timezone } : {}),
            metadata: {
              ...prevMeta,
              extractionMethod: 'mailto',
              referredFromQueueId: qRow.id,
              referredFromEmail: qRow.prospect_email || null,
            },
            updated_at: nowIso,
          };

          const { data: refRows, error: refErr } = await adm
            .from('growth_auto_outreach_queue')
            .upsert(referralPayload, { onConflict: 'dedupe_key' })
            .select('*')
            .limit(1);
          const refItem = Array.isArray(refRows) ? refRows[0] : refRows;
          if (refErr || !refItem) {
            return res.status(500).json({
              error: 'Failed To Queue Referred Manager For Autonomous Outreach.',
            });
          }

          return res.status(200).json({
            ok: true,
            action: body.action,
            queueId,
            subAction: 'queue_referral',
            queuedReferralEmail: referredEmail,
            item: refItem,
          });
        }

        let patch = { updated_at: nowIso };
        let ownerProtected = false;

        if (subAction === 'pause') {
          patch = {
            outreach_status: 'skipped',
            next_touch_after: null,
            last_error: 'operator_paused',
            updated_at: nowIso,
          };
        } else if (subAction === 'requeue') {
          patch = {
            outreach_status: 'queued',
            touch_count: 0,
            next_touch_after: null,
            last_error: null,
            updated_at: nowIso,
          };
        } else if (subAction === 'rotate_alternate') {
          const currentEmail = String(qRow.prospect_email || '').trim().toLowerCase();
          const rawAlts = Array.isArray(qRow.alternate_emails) ? qRow.alternate_emails : [];
          const cleanedAlts = rawAlts
            .map((e) => String(e || '').trim().toLowerCase())
            .filter((e) => e && e.includes('@') && e !== currentEmail);
          if (cleanedAlts.length === 0) {
            return res.status(400).json({
              error: 'No Alternate Inbox Available For This Prospect.',
            });
          }
          const nextEmail = cleanedAlts[0];
          const remainingAlts = cleanedAlts.slice(1);
          const nextDomain = nextEmail.split('@')[1] || null;
          patch = {
            prospect_email: nextEmail,
            alternate_emails: remainingAlts,
            recipient_domain: nextDomain,
            fallback_attempted: true,
            outreach_status: 'queued',
            touch_count: 0,
            next_touch_after: null,
            last_error: null,
            updated_at: nowIso,
          };
        } else if (subAction === 'suppress') {
          const normEmail = String(qRow.prospect_email || '').trim().toLowerCase();
          const ownerEmails = await resolveOwnerProtectedEmails(adm);
          if (normEmail && ownerEmails.has(normEmail)) {
            ownerProtected = true;
          }
          if (!ownerProtected && qRow.captured_lead_id) {
            try {
              const { data: capRow, error: capErr } = await adm
                .from('growth_captured_leads')
                .select('id, converted_user_id')
                .eq('id', qRow.captured_lead_id)
                .maybeSingle();
              if (!capErr && String(capRow?.converted_user_id || '') === OWNER_USER_ID) {
                ownerProtected = true;
              }
            } catch {
              /* fail-soft captured lead owner check */
            }
          }
          if (normEmail && normEmail.includes('@') && !ownerProtected) {
            const { data: sData, error: sErr } = await adm
              .from('growth_suppressions')
              .upsert(
                {
                  suppression_type: 'email',
                  normalized_value: normEmail,
                  reason: 'admin_crm_suppress',
                },
                { onConflict: 'suppression_type,normalized_value' }
              )
              .select('id');
            if (sErr) void sData;
          }
          patch = {
            outreach_status: 'unsubscribed',
            next_touch_after: null,
            updated_at: nowIso,
          };
        }

        const { data: updatedRows, error: updErr } = await adm
          .from('growth_auto_outreach_queue')
          .update(patch)
          .eq('id', queueId)
          .select('*')
          .limit(1);
        const updatedItem = Array.isArray(updatedRows) ? updatedRows[0] : updatedRows;
        if (updErr || !updatedItem) {
          return res
            .status(500)
            .json({ error: 'Failed To Update Autonomous Outreach Queue Item.' });
        }

        return res.status(200).json({
          ok: true,
          action: body.action,
          queueId,
          subAction,
          ...(subAction === 'suppress' ? { ownerProtected, suppressed: !ownerProtected } : {}),
          item: updatedItem,
        });
      }

      if (body.action === 'coalesce_duplicate_leads') {
        const primaryId = String(body.primaryId || '').trim();
        if (!UUID_RE.test(primaryId)) {
          return res.status(400).json({ error: 'Valid primaryId UUID Is Required.' });
        }
        const rawDupIds = Array.isArray(body.duplicateIds) ? body.duplicateIds : [];
        const duplicateIds = [
          ...new Set(
            rawDupIds
              .map((id) => String(id || '').trim())
              .filter((id) => UUID_RE.test(id) && id !== primaryId)
          ),
        ].slice(0, 50);

        if (duplicateIds.length === 0) {
          return res.status(400).json({
            error: 'Provide At Least One Valid Secondary UUID In duplicateIds.',
          });
        }

        const allIds = [primaryId, ...duplicateIds];
        const { data: rowsToMerge, error: mergeReadErr } = await adm
          .from('growth_captured_leads')
          .select('id, table_code, tool_config')
          // in-list: bounded max 51 coalesced lead UUIDs (1 primary + max 50 duplicates)
          .in('id', allIds);

        if (mergeReadErr || !Array.isArray(rowsToMerge)) {
          return res.status(500).json({ error: 'Failed To Load Duplicate Lead Records.' });
        }

        const primaryRow = rowsToMerge.find((r) => r.id === primaryId);
        if (!primaryRow) {
          return res.status(404).json({ error: 'Primary Lead Not Found.' });
        }

        const secondaryRows = rowsToMerge.filter((r) => r.id !== primaryId);
        if (secondaryRows.length === 0) {
          return res.status(404).json({ error: 'No Matching Duplicate Lead Rows Found.' });
        }

        const nowIso = new Date().toISOString();
        const primaryTc =
          primaryRow.tool_config && typeof primaryRow.tool_config === 'object' && !Array.isArray(primaryRow.tool_config)
            ? primaryRow.tool_config
            : {};
        const prevMergedCodes = Array.isArray(primaryTc.mergedTableCodes) ? primaryTc.mergedTableCodes : [];
        const prevMergedIds = Array.isArray(primaryTc.mergedLeadIds) ? primaryTc.mergedLeadIds : [];
        const mergedTableCodes = [
          ...new Set([
            ...prevMergedCodes,
            ...secondaryRows.map((r) => r.table_code).filter(Boolean),
          ]),
        ];
        const mergedLeadIds = [
          ...new Set([
            ...prevMergedIds,
            ...secondaryRows.map((r) => r.id),
          ]),
        ];

        const nextPrimaryTc = {
          ...primaryTc,
          mergedTableCodes,
          mergedLeadIds,
          lastCoalescedAt: nowIso,
        };

        const { data: updPrimary, error: updPrimaryErr } = await adm
          .from('growth_captured_leads')
          .update({ tool_config: nextPrimaryTc, updated_at: nowIso })
          .eq('id', primaryId)
          .select('id, table_code, tool_config')
          .maybeSingle();

        if (updPrimaryErr || !updPrimary) {
          return res.status(500).json({ error: 'Failed To Update Primary Coalesced Lead.' });
        }

        let coalescedCount = 0;
        for (const sec of secondaryRows) {
          const secTc =
            sec.tool_config && typeof sec.tool_config === 'object' && !Array.isArray(sec.tool_config)
              ? sec.tool_config
              : {};
          const nextSecTc = {
            ...secTc,
            mergedIntoLeadId: primaryId,
            mergedAt: nowIso,
          };
          const { data: updSec, error: updSecErr } = await adm
            .from('growth_captured_leads')
            .update({ tool_config: nextSecTc, updated_at: nowIso })
            .eq('id', sec.id)
            .select('id')
            .maybeSingle();
          if (updSecErr || !updSec) {
            return res.status(500).json({ error: 'Failed To Mark Duplicate Lead As Coalesced.' });
          }
          coalescedCount += 1;
        }

        return res.status(200).json({
          ok: true,
          primaryId,
          coalescedCount,
          mergedLeadIds,
          mergedTableCodes,
        });
      }

      if (body.action === 'simulate_comment_dm') {
        const rawComment = String(body.commentText || body.keyword || '').trim().slice(0, 500);
        if (!rawComment) {
          return res.status(400).json({ error: 'Provide keyword Or commentText To Simulate.' });
        }
        const cleanPlatform = ['instagram', 'facebook', 'youtube', 'tiktok', 'x', 'linkedin', 'twitch', 'kick'].includes(
          String(body.platform || '').toLowerCase()
        )
          ? String(body.platform).toLowerCase()
          : 'instagram';
        const rawHandle = String(body.handle || 'poker_creator_demo').trim().slice(0, 80);
        const normHandle = normalizeHandle(rawHandle);
        const match = matchCommentKeyword(rawComment);
        const resolvedVertical = match?.vertical || 'home_games';
        const refCode = generateRefCode();
        const drafted = draftLeadMessages({
          vertical: resolvedVertical,
          language: 'en',
          quoteWish: [rawComment],
          refCode,
        });
        const disclosureDraft = buildGovernanceSafeSocialDraft({
          vertical: resolvedVertical,
          platform: cleanPlatform,
          author_handle: normHandle,
          quote_wish: [rawComment],
          ref_code: refCode,
          prebuilt_asset_path: drafted.prebuiltAssetPath,
        });
        const webhookDiagnostics = buildWebhookDiagnostics(process.env);
        const simCommentId = `sim_${crypto.randomBytes(6).toString('hex')}`;
        const funnelUrl = `https://smarter.poker${drafted.prebuiltAssetPath}`;
        const dmPreview = `Here is your Smarter.Poker setup link: ${funnelUrl}`;

        return res.status(200).json({
          ok: true,
          simulated: true,
          dryRun: true,
          simulationId: simCommentId,
          matched: Boolean(match),
          matchedKeyword: match?.keyword || null,
          keywordMatched: match?.keyword || null,
          matchedVertical: resolvedVertical,
          vertical: resolvedVertical,
          platform: cleanPlatform,
          handle: normHandle,
          refCode,
          funnelUrl,
          prebuiltAssetPath: drafted.prebuiltAssetPath,
          dmText: dmPreview,
          dmPreview,
          publicReply: drafted.publicKeywordReply,
          publicKeywordReply: drafted.publicKeywordReply,
          disclosureDraft,
          webhookDiagnostics,
        });
      }

      if (body.action === 'mark_social_outreach_sent') {
        const mfaGate = await ensureWriteSecondFactor(req, gate);
        if (!mfaGate.ok) {
          return res.status(mfaGate.status || 403).json(mfaGate.body || { error: 'Second Factor Required.' });
        }
        const leadId = String(body.leadId || body.id || '').trim();
        if (!UUID_RE.test(leadId)) {
          return res.status(400).json({ error: 'Valid Lead UUID Is Required.' });
        }
        const explicitTable =
          body.leadTable === 'captured' || body.targetTable === 'growth_captured_leads'
            ? 'captured'
            : body.leadTable === 'social' || body.targetTable === 'growth_social_leads'
              ? 'social'
              : null;
        const nowIso = new Date().toISOString();

        if (explicitTable !== 'captured') {
          const { data: socRows, error: socReadErr } = await adm
            .from('growth_social_leads')
            .select('id, status, admin_notes')
            .eq('id', leadId)
            .limit(1);
          const socRow = !socReadErr && Array.isArray(socRows) ? socRows[0] : socRows;
          if (socRow) {
            const nextNotes = serializeSocialLeadMeta(socRow.admin_notes, {
              triageStatus: 'contacted',
              ...(typeof body.note === 'string' && body.note.trim()
                ? { note: body.note.trim().slice(0, 1000) }
                : {}),
            });
            const { data: updatedSocRows, error: updSocErr } = await adm
              .from('growth_social_leads')
              .update({
                status: 'messaged',
                messaged_at: nowIso,
                admin_notes: nextNotes,
                updated_at: nowIso,
              })
              .eq('id', leadId)
              .select('*')
              .limit(1);
            const updatedSoc = Array.isArray(updatedSocRows) ? updatedSocRows[0] : updatedSocRows;
            if (updSocErr || !updatedSoc) {
              return res.status(500).json({ error: 'Failed To Mark Social Outreach As Sent.' });
            }
            return res.status(200).json({
              ok: true,
              action: 'mark_social_outreach_sent',
              leadTable: 'social',
              leadId,
              status: 'messaged',
              triageStatus: 'contacted',
              messagedAt: nowIso,
              lead: projectSocialLeadRow(updatedSoc),
            });
          }
          if (explicitTable === 'social') {
            return res.status(404).json({ error: 'Social Lead Not Found.' });
          }
        }

        const { data: capRows, error: capReadErr } = await adm
          .from('growth_captured_leads')
          .select('id, triage_status, tool_config')
          .eq('id', leadId)
          .limit(1);
        const capRow = !capReadErr && Array.isArray(capRows) ? capRows[0] : capRows;
        if (capReadErr || !capRow) {
          return res.status(404).json({ error: 'Lead Not Found.' });
        }
        const existingTc =
          capRow.tool_config && typeof capRow.tool_config === 'object' && !Array.isArray(capRow.tool_config)
            ? capRow.tool_config
            : {};
        const nextTc = {
          ...existingTc,
          triageStatus: 'contacted',
          outreachMarkedAt: nowIso,
        };
        const { data: updatedCapRows, error: updCapErr } = await adm
          .from('growth_captured_leads')
          .update({
            triage_status: 'contacted',
            tool_config: nextTc,
            updated_at: nowIso,
          })
          .eq('id', leadId)
          .select('*')
          .limit(1);
        const updatedCap = Array.isArray(updatedCapRows) ? updatedCapRows[0] : updatedCapRows;
        if (updCapErr || !updatedCap) {
          return res.status(500).json({ error: 'Failed To Mark Captured Lead Contacted.' });
        }
        return res.status(200).json({
          ok: true,
          action: 'mark_social_outreach_sent',
          leadTable: 'captured',
          leadId,
          status: 'contacted',
          triageStatus: 'contacted',
          messagedAt: nowIso,
          lead: projectCapturedLeadRow(updatedCap),
        });
      }

      if (body.action === 'triage_lead') {
        const leadTable =
          body.leadTable === 'social' || body.targetTable === 'growth_social_leads'
            ? 'social'
            : 'captured';
        const leadId = String(body.leadId || body.id || '').trim();
        if (!UUID_RE.test(leadId)) {
          return res.status(400).json({ error: 'Valid Lead UUID Is Required.' });
        }
        const rawStatus = String(body.triageStatus || body.triage_status || '').trim().toLowerCase();
        const allowedTriage = new Set([
          'new',
          'contacted',
          'vip_starred',
          'snoozed',
          'snooze_7d',
          'converted',
          'suppressed',
        ]);
        if (!allowedTriage.has(rawStatus)) {
          return res.status(400).json({ error: 'Invalid Triage Status.' });
        }
        const normalizedTriage = rawStatus === 'snooze_7d' ? 'snoozed' : rawStatus;
        const nowIso = new Date().toISOString();
        const snoozeUntilIso =
          normalizedTriage === 'snoozed'
            ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
            : null;

        if (leadTable === 'captured') {
          const { data: capRow, error: capReadErr } = await adm
            .from('growth_captured_leads')
            .select('id, email, phone_e164, converted_user_id, tool_config')
            .eq('id', leadId)
            .maybeSingle();
          if (capReadErr || !capRow) {
            return res.status(404).json({ error: 'Captured Lead Not Found.' });
          }
          const existingTc =
            capRow.tool_config && typeof capRow.tool_config === 'object' && !Array.isArray(capRow.tool_config)
              ? capRow.tool_config
              : {};
          const nextTc = {
            ...existingTc,
            triageStatus: normalizedTriage,
            triageSnoozedUntil: snoozeUntilIso,
          };
          const dbCapturedTriage = [
            'new',
            'contacted',
            'vip_starred',
            'snooze_7d',
            'snoozed',
            'converted',
            'suppressed',
          ].includes(normalizedTriage)
            ? normalizedTriage
            : 'new';
          const { data: updatedCap, error: updCapErr } = await adm
            .from('growth_captured_leads')
            .update({ tool_config: nextTc, triage_status: dbCapturedTriage, updated_at: nowIso })
            .eq('id', leadId)
            .select('*')
            .maybeSingle();
          if (updCapErr || !updatedCap) {
            return res.status(500).json({ error: 'Failed To Update Captured Lead Triage.' });
          }
          if (
            normalizedTriage === 'suppressed' &&
            String(capRow.converted_user_id || '') !== OWNER_USER_ID
          ) {
            const supRows = [];
            if (capRow.email) {
              supRows.push({
                suppression_type: 'email',
                normalized_value: capRow.email.trim().toLowerCase(),
                reason: 'admin_triage_suppress',
              });
            }
            if (capRow.phone_e164) {
              supRows.push({
                suppression_type: 'phone',
                normalized_value: capRow.phone_e164.trim(),
                reason: 'admin_triage_suppress',
              });
            }
            if (supRows.length > 0) {
              const { data: sData, error: sErr } = await adm
                .from('growth_suppressions')
                .upsert(supRows, { onConflict: 'suppression_type,normalized_value' })
                .select('id');
              if (sErr) void sData;
            }
          }
          return res.status(200).json({
            ok: true,
            leadTable,
            leadId,
            triageStatus: normalizedTriage,
            lead: projectCapturedLeadRow(updatedCap),
          });
        }

        const { data: socRow, error: socReadErr } = await adm
          .from('growth_social_leads')
          .select('id, normalized_handle, status, admin_notes')
          .eq('id', leadId)
          .maybeSingle();
        if (socReadErr || !socRow) {
          return res.status(404).json({ error: 'Social Lead Not Found.' });
        }
        const nextNotes = serializeSocialLeadMeta(socRow.admin_notes, {
          triageStatus: normalizedTriage,
          triageSnoozedUntil: snoozeUntilIso,
        });
        const socPatch = { admin_notes: nextNotes, updated_at: nowIso };
        if (normalizedTriage === 'contacted') {
          socPatch.status = 'messaged';
          socPatch.messaged_at = nowIso;
        } else if (normalizedTriage === 'converted') {
          socPatch.status = 'converted';
          socPatch.converted_at = nowIso;
        } else if (normalizedTriage === 'suppressed') {
          socPatch.status = 'suppressed';
        }
        const { data: updatedSoc, error: updSocErr } = await adm
          .from('growth_social_leads')
          .update(socPatch)
          .eq('id', leadId)
          .select('*')
          .maybeSingle();
        if (updSocErr || !updatedSoc) {
          return res.status(500).json({ error: 'Failed To Update Social Lead Triage.' });
        }
        if (normalizedTriage === 'suppressed' && socRow.normalized_handle) {
          const { data: sData, error: sErr } = await adm
            .from('growth_suppressions')
            .upsert(
              {
                suppression_type: 'handle',
                normalized_value: socRow.normalized_handle,
                reason: 'admin_triage_suppress',
              },
              { onConflict: 'suppression_type,normalized_value' }
            )
            .select('id');
          if (sErr) void sData;
        }
        return res.status(200).json({
          ok: true,
          leadTable,
          leadId,
          triageStatus: normalizedTriage,
          lead: projectSocialLeadRow(updatedSoc),
        });
      }

      const incoming = Array.isArray(body.leads) ? body.leads.slice(0, 120) : [];
      if (incoming.length === 0) {
        return res.status(400).json({ error: 'Provide A Non-Empty `leads` Array (Max 120 Per Batch).' });
      }

      // Preload handle suppressions for all 120 incoming normalized handles
      const normHandles = [
        ...new Set(
          incoming.map((l) =>
            normalizeHandle(l?.authorHandle || l?.author_handle || l?.author)
          )
        ),
      ];
      const suppressedHandles = new Set();
      for (let i = 0; i < normHandles.length; i += 100) {
        const { data: supRows, error: supErr } = await adm
          .from('growth_suppressions')
          .select('normalized_value')
          .eq('suppression_type', 'handle')
          // in-list: bounded max 100 batch-ingested handles per chunk
          .in('normalized_value', normHandles.slice(i, i + 100));
        if (!supErr && Array.isArray(supRows)) {
          for (const s of supRows) suppressedHandles.add(s.normalized_value);
        }
      }

      // Pre-fetch existing growth_social_leads by post_url so triage/digest/playbook metadata & geo/ref_code are preserved
      const incomingUrls = [
        ...new Set(
          incoming
            .map((l) => sanitizeHttpUrl(l?.postUrl || l?.post_url || l?.url, 500))
            .filter(Boolean)
        ),
      ];
      const existingByKey = new Map();
      const existingByUrl = new Map();
      for (let i = 0; i < incomingUrls.length; i += 100) {
        const urls = incomingUrls.slice(i, i + 100);
        try {
          const { data: exRows, error: exErr } = await adm
            .from('growth_social_leads')
            .select(
              'platform, normalized_handle, post_url, ref_code, city, state, matched_venue_slug, matched_venue_name, admin_notes, hourly_digest_included_at, morning_playbook_included_at'
            )
            // in-list: bounded max 100 batch-ingested post_url values
            .in('post_url', urls.slice(0, 100));
          if (!exErr && Array.isArray(exRows)) {
            for (const row of exRows) {
              if (!row?.post_url) continue;
              existingByKey.set(`${row.platform}|${row.normalized_handle}|${row.post_url}`, row);
              if (!existingByUrl.has(row.post_url)) existingByUrl.set(row.post_url, row);
            }
          }
        } catch {
          /* non-blocking existing social lead lookup */
        }
      }

      const rejected = [];
      const dedupedUpserts = new Map();

      for (let idx = 0; idx < incoming.length; idx += 1) {
        const item = incoming[idx] || {};
        const authorHandle = String(
          item.authorHandle || item.author_handle || item.author || ''
        )
          .trim()
          .slice(0, 120);
        const vertCheck = resolveValidVertical(item.vertical);
        if (!vertCheck.ok) {
          rejected.push({ index: idx, authorHandle, reason: vertCheck.error });
          continue;
        }
        const vertical = vertCheck.vertical;
        const rawPlat = String(item.platform || 'web').trim().toLowerCase();
        const normLogicalPlat = rawPlat === 'twitter' ? 'x' : rawPlat;
        const platform = ALLOWED_PLATFORMS.includes(normLogicalPlat) ? normLogicalPlat : 'web';
        const language = normalizeGrowthLang(item.language);
        const rawText =
          typeof item.rawText === 'string'
            ? item.rawText.trim()
            : typeof item.raw_text === 'string'
              ? item.raw_text.trim()
              : typeof item.text === 'string'
                ? item.text.trim()
                : '';
        const rawPostUrl =
          typeof item.postUrl === 'string'
            ? item.postUrl.trim()
            : typeof item.post_url === 'string'
              ? item.post_url.trim()
              : typeof item.url === 'string'
                ? item.url.trim()
                : '';
        const postUrl = sanitizeHttpUrl(rawPostUrl, 500);
        const rawAuthorUrl =
          typeof item.authorUrl === 'string'
            ? item.authorUrl
            : typeof item.author_url === 'string'
              ? item.author_url
              : null;
        const authorUrl = rawAuthorUrl ? sanitizeHttpUrl(rawAuthorUrl, 300) : null;

        if (!rawText || !postUrl || !authorHandle) {
          rejected.push({ index: idx, reason: 'Missing rawText, valid http(s) postUrl, or authorHandle' });
          continue;
        }
        if (isAgilePlanningPokerNoise(rawText) || isNonPokerHarvestNoise(rawText)) {
          rejected.push({ index: idx, authorHandle, reason: 'Rejected non-poker noise (Agile planning poker, music lyrics, or slot blotter)' });
          continue;
        }

        const normalizedHandle = normalizeHandle(authorHandle);
        if (suppressedHandles.has(normalizedHandle)) {
          rejected.push({ index: idx, authorHandle, reason: 'Suppressed in Do-Not-Contact list' });
          continue;
        }

        const quoteCheck = verifyVerbatimQuotes(rawText, {
          problem: item.problem || item.quoteProblem || item.quote_problem,
          wish: item.wish || item.quoteWish || item.quote_wish,
          objection: item.objection || item.quoteObjection || item.quote_objection,
        });
        if (!quoteCheck.ok) {
          rejected.push({ index: idx, authorHandle, reason: quoteCheck.errors.join('; ') });
          continue;
        }

        const dbVertical = toDbGrowthVertical(vertical);
        const dbPlatform = toDbSocialPlatform(platform);
        const dedupeKey = `${dbPlatform}|${normalizedHandle}|${postUrl}`;
        const existingRow = existingByKey.get(dedupeKey) || existingByUrl.get(postUrl) || null;

        const geo = extractGeoFromPokerText(rawText);
        const explicitCity =
          typeof item.city === 'string' && item.city.trim() ? item.city.trim().slice(0, 80) : null;
        const explicitState =
          typeof item.state === 'string' && item.state.trim()
            ? item.state.trim().slice(0, 32)
            : null;
        const city = explicitCity || geo.city || existingRow?.city || null;
        const state = explicitState || geo.state || existingRow?.state || null;
        const matchedVenue = city ? await matchLocalVenueByCity(adm, city) : null;
        const resolvedVenueSlug =
          matchedVenue?.slug || geo.matched_venue_slug || existingRow?.matched_venue_slug || null;
        const resolvedVenueName =
          matchedVenue?.name || geo.matched_venue_name || existingRow?.matched_venue_name || null;
        const itemPublishedAt =
          item.publishedAt || item.published_at || item.createdAt || item.created_at || null;

        const { whaleScore, leadTier } = scoreSocialLead({
          vertical,
          rawText,
          quoteProblem: quoteCheck.verified.problem,
          quoteWish: quoteCheck.verified.wish,
          matchedVenueSlug: resolvedVenueSlug,
          publishedAt: itemPublishedAt,
        });
        const urgency = detectSocialLeadUrgency({
          text: rawText,
          publishedAt: itemPublishedAt,
        });

        const rawEventMonth = item.eventMonth ?? item.event_month;
        const { eventMonth, nextAnniversaryRemindAt } = detectEventMonthAndAnniversary(
          rawText,
          Number.isInteger(rawEventMonth) ? rawEventMonth : null
        );

        const rawRefCode = item.refCode || item.ref_code;
        const refCode =
          typeof rawRefCode === 'string' && /^lf_[a-z0-9_-]{4,40}$/i.test(rawRefCode)
            ? rawRefCode
            : existingRow?.ref_code && /^lf_[a-z0-9_-]{4,40}$/i.test(existingRow.ref_code)
              ? existingRow.ref_code
              : generateRefCode();

        const resolvedCity = city || matchedVenue?.city || null;
        const resolvedState = state || matchedVenue?.state || null;

        const drafted = draftLeadMessages({
          vertical,
          language,
          quoteProblem: quoteCheck.verified.problem,
          quoteWish: quoteCheck.verified.wish,
          city: resolvedCity || '',
          matchedVenueName: resolvedVenueName || '',
          matchedVenueSlug: resolvedVenueSlug || '',
          refCode,
        });
        const personalizedAssetPath =
          buildPersonalizedStartAssetPath({
            vertical,
            organizationName: item.organizationName || item.organization_name || null,
            authorHandle,
            rawText,
            city: resolvedCity || '',
            state: resolvedState || '',
            matchedVenueSlug: resolvedVenueSlug || '',
            language,
            refCode,
          }) || drafted.prebuiltAssetPath;

        const approvalDraft = buildGovernanceSafeSocialDraft({
          vertical,
          language,
          platform,
          quote_problem: quoteCheck.verified.problem,
          quote_wish: quoteCheck.verified.wish,
          city: resolvedCity || '',
          matched_venue_name: resolvedVenueName || '',
          matched_venue_slug: resolvedVenueSlug || '',
          ref_code: refCode,
          prebuilt_asset_path: personalizedAssetPath,
        });
        const tagParts = [];
        if (urgency.adminTag) tagParts.push(urgency.adminTag);
        if (vertical !== dbVertical) tagParts.push(`[${vertical.toUpperCase()}]`);
        if (platform !== dbPlatform) tagParts.push(`[PLATFORM: ${platform.toUpperCase()}]`);
        const rawOperatorNote = typeof item.admin_notes === 'string' ? item.admin_notes.trim() : '';
        const cleanedOperatorNote = urgency.adminTag
          ? rawOperatorNote.replace(urgency.adminTag, '').trim()
          : rawOperatorNote;
        const noteWithTags = [tagParts.join(' '), cleanedOperatorNote].filter(Boolean).join(' ').trim();
        const adminNotes = serializeSocialLeadMeta(existingRow?.admin_notes || '', {
          ...(noteWithTags ? { note: noteWithTags } : {}),
          ...(platform !== dbPlatform ? { originalPlatform: platform } : {}),
          ...(vertical !== dbVertical ? { verticalSubtype: vertical } : {}),
          ...(urgency.urgencyTier !== 'standard' ? { urgencyTier: urgency.urgencyTier } : {}),
          ...(existingRow?.hourly_digest_included_at
            ? { hourlyDigestIncludedAt: existingRow.hourly_digest_included_at }
            : {}),
          ...(existingRow?.morning_playbook_included_at
            ? { morningPlaybookIncludedAt: existingRow.morning_playbook_included_at }
            : {}),
          approvalDraftText: approvalDraft,
        });

        const rawSourceKind = String(item.sourceKind || item.source_kind || '').trim();
        dedupedUpserts.set(dedupeKey, {
          ref_code: refCode,
          vertical: dbVertical,
          language,
          platform: dbPlatform,
          source_kind: ALLOWED_SOCIAL_SOURCE_KINDS.includes(rawSourceKind)
            ? toDbSocialSourceKind(rawSourceKind)
            : 'post',
          author_handle: authorHandle,
          normalized_handle: normalizedHandle,
          author_url: authorUrl,
          post_url: postUrl,
          raw_text: rawText.slice(0, 5000),
          quote_problem: quoteCheck.verified.problem,
          quote_wish: quoteCheck.verified.wish,
          quote_objection: quoteCheck.verified.objection,
          why_fit: typeof (item.whyFit ?? item.why_fit) === 'string' ? String(item.whyFit ?? item.why_fit).trim().slice(0, 300) : null,
          whale_score: whaleScore,
          lead_tier: leadTier,
          urgency_tier: urgency.urgencyTier,
          city: resolvedCity,
          state: resolvedState,
          matched_venue_slug: resolvedVenueSlug,
          matched_venue_name: resolvedVenueName,
          event_month: eventMonth,
          next_anniversary_remind_at: nextAnniversaryRemindAt,
          search_query: typeof (item.searchQuery ?? item.search_query) === 'string' ? String(item.searchQuery ?? item.search_query).trim().slice(0, 160) : null,
          public_keyword_reply: typeof (item.publicKeywordReply ?? item.public_keyword_reply) === 'string' && String(item.publicKeywordReply ?? item.public_keyword_reply).trim()
            ? String(item.publicKeywordReply ?? item.public_keyword_reply).trim().slice(0, 600)
            : drafted.publicKeywordReply,
          outreach_message: typeof (item.outreachMessage ?? item.outreach_message) === 'string' && String(item.outreachMessage ?? item.outreach_message).trim()
            ? String(item.outreachMessage ?? item.outreach_message).trim().slice(0, 1000)
            : drafted.outreachMessage,
          prebuilt_asset_path: personalizedAssetPath,
          admin_notes: adminNotes,
          updated_at: new Date().toISOString(),
        });
      }

      const toUpsert = [...dedupedUpserts.values()];

      let saved = [];
      if (toUpsert.length > 0) {
        const { data: upsertedRows, error: upErr } = await adm
          .from('growth_social_leads')
          .upsert(toUpsert, { onConflict: 'platform,normalized_handle,post_url' })
          .select('id, ref_code, vertical, platform, author_handle, whale_score, lead_tier, prebuilt_asset_path');
        if (upErr || !upsertedRows) {
          return res.status(500).json({ error: upErr?.message || 'Failed To Save Social Leads.' });
        }
        saved = upsertedRows;
      }

      return res.status(200).json({
        ok: true,
        ingestedCount: saved.length,
        rejectedCount: rejected.length,
        saved,
        rejected,
      });
    }

    // ── PATCH: Update Status, Notes, Mark Outreach Sent, Or Add Do-Not-Contact Suppression ──
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    if (body.action === 'mark_social_outreach_sent') {
      const mfaGate = await ensureWriteSecondFactor(req, gate);
      if (!mfaGate.ok) {
        return res.status(mfaGate.status || 403).json(mfaGate.body || { error: 'Second Factor Required.' });
      }
      const patchLeadId = String(body.leadId || body.id || '').trim();
      if (!UUID_RE.test(patchLeadId)) {
        return res.status(400).json({ error: 'Valid Lead UUID Is Required.' });
      }
      const explicitTable =
        body.leadTable === 'captured' || body.targetTable === 'growth_captured_leads'
          ? 'captured'
          : body.leadTable === 'social' || body.targetTable === 'growth_social_leads'
            ? 'social'
            : null;
      const nowIso = new Date().toISOString();

      if (explicitTable !== 'captured') {
        const { data: socRows, error: socReadErr } = await adm
          .from('growth_social_leads')
          .select('id, status, admin_notes')
          .eq('id', patchLeadId)
          .limit(1);
        const socRow = !socReadErr && Array.isArray(socRows) ? socRows[0] : socRows;
        if (socRow) {
          const nextNotes = serializeSocialLeadMeta(socRow.admin_notes, {
            triageStatus: 'contacted',
            ...(typeof body.note === 'string' && body.note.trim()
              ? { note: body.note.trim().slice(0, 1000) }
              : {}),
          });
          const { data: updatedSocRows, error: updSocErr } = await adm
            .from('growth_social_leads')
            .update({
              status: 'messaged',
              messaged_at: nowIso,
              admin_notes: nextNotes,
              updated_at: nowIso,
            })
            .eq('id', patchLeadId)
            .select('*')
            .limit(1);
          const updatedSoc = Array.isArray(updatedSocRows) ? updatedSocRows[0] : updatedSocRows;
          if (updSocErr || !updatedSoc) {
            return res.status(500).json({ error: 'Failed To Mark Social Outreach As Sent.' });
          }
          return res.status(200).json({
            ok: true,
            action: 'mark_social_outreach_sent',
            leadTable: 'social',
            leadId: patchLeadId,
            status: 'messaged',
            triageStatus: 'contacted',
            messagedAt: nowIso,
            lead: projectSocialLeadRow(updatedSoc),
          });
        }
        if (explicitTable === 'social') {
          return res.status(404).json({ error: 'Social Lead Not Found.' });
        }
      }

      const { data: capRows, error: capReadErr } = await adm
        .from('growth_captured_leads')
        .select('id, triage_status, tool_config')
        .eq('id', patchLeadId)
        .limit(1);
      const capRow = !capReadErr && Array.isArray(capRows) ? capRows[0] : capRows;
      if (capReadErr || !capRow) {
        return res.status(404).json({ error: 'Lead Not Found.' });
      }
      const existingTc =
        capRow.tool_config && typeof capRow.tool_config === 'object' && !Array.isArray(capRow.tool_config)
          ? capRow.tool_config
          : {};
      const nextTc = { ...existingTc, triageStatus: 'contacted', outreachMarkedAt: nowIso };
      const { data: updatedCapRows, error: updCapErr } = await adm
        .from('growth_captured_leads')
        .update({ triage_status: 'contacted', tool_config: nextTc, updated_at: nowIso })
        .eq('id', patchLeadId)
        .select('*')
        .limit(1);
      const updatedCap = Array.isArray(updatedCapRows) ? updatedCapRows[0] : updatedCapRows;
      if (updCapErr || !updatedCap) {
        return res.status(500).json({ error: 'Failed To Mark Captured Lead Contacted.' });
      }
      return res.status(200).json({
        ok: true,
        action: 'mark_social_outreach_sent',
        leadTable: 'captured',
        leadId: patchLeadId,
        status: 'contacted',
        triageStatus: 'contacted',
        messagedAt: nowIso,
        lead: projectCapturedLeadRow(updatedCap),
      });
    }

    if (body.action === 'suppress') {
      const sType = ['email', 'phone', 'handle'].includes(body.suppressionType)
        ? body.suppressionType
        : 'handle';
      const rawVal = String(body.value || '').trim();
      const normVal = sType === 'handle' ? normalizeHandle(rawVal) : rawVal.toLowerCase();
      if (!normVal) {
        return res.status(400).json({ error: 'Suppression Value Is Required.' });
      }

      const { data: supRow, error: supErr } = await adm
        .from('growth_suppressions')
        .upsert(
          {
            suppression_type: sType,
            normalized_value: normVal,
            reason: typeof body.reason === 'string' ? body.reason.trim().slice(0, 120) : 'manual_dnc',
          },
          { onConflict: 'suppression_type,normalized_value' }
        )
        .select('id, suppression_type, normalized_value')
        .maybeSingle();

      if (supErr || !supRow) {
        return res.status(500).json({ error: 'Failed To Save Suppression.' });
      }

      if (sType === 'handle') {
        const { data: marked, error: markErr } = await adm
          .from('growth_social_leads')
          .update({ status: 'suppressed', updated_at: new Date().toISOString() })
          .eq('normalized_handle', normVal)
          .select('id');
        if (markErr) void marked;
      }

      return res.status(200).json({ ok: true, suppression: supRow });
    }

    const leadId = String(body.id || '').trim();
    if (!UUID_RE.test(leadId)) {
      return res.status(400).json({ error: 'Valid Lead UUID Is Required.' });
    }

    const patch = { updated_at: new Date().toISOString() };
    if (body.status !== undefined) {
      if (!ALLOWED_LEAD_STATUSES.includes(body.status)) {
        return res.status(400).json({ error: 'Invalid Lead Status.' });
      }
      patch.status = body.status;
      if (body.status === 'messaged') patch.messaged_at = new Date().toISOString();
      if (body.status === 'clicked') patch.clicked_at = new Date().toISOString();
      if (body.status === 'captured') patch.captured_at = new Date().toISOString();
      if (body.status === 'converted') patch.converted_at = new Date().toISOString();
    }
    if (body.adminNotes !== undefined) {
      const { data: currSoc, error: currErr } = await adm
        .from('growth_social_leads')
        .select('admin_notes')
        .eq('id', leadId)
        .maybeSingle();
      patch.admin_notes = serializeSocialLeadMeta(
        !currErr && currSoc ? currSoc.admin_notes : '',
        { note: String(body.adminNotes ?? '').slice(0, 2000) }
      );
    }

    const { data: updated, error: updErr } = await adm
      .from('growth_social_leads')
      .update(patch)
      .eq('id', leadId)
      .select('*')
      .maybeSingle();

    if (updErr) {
      return res.status(500).json({ error: updErr.message || 'Update Failed.' });
    }
    if (!updated) {
      return res.status(404).json({ error: 'Lead Not Found.' });
    }

    return res.status(200).json({ ok: true, lead: projectSocialLeadRow(updated) });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}

export default withAdminSecondFactor(handler);
