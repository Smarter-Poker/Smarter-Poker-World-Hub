/**
 * POST /api/growth/capture
 * ============================================================================
 * 2-Step Progressive Multi-Vertical Lead Capture, Seat Waitlist & Roster API
 *
 * Step 1 (`step: 1` or omitted):
 *  - Enforces anti-bot honeypot, elapsed interaction time & disposable-domain gate
 *  - Validates email / phone (including typo suggestions via emailValidation.mjs)
 *  - Enforces Do-Not-Contact suppression check (`growth_suppressions`)
 *  - Enforces parent table `max_seats` capacity (auto-waitlists overflow RSVPs)
 *  - Atomically upserts `growth_captured_leads` on `(vertical, contact_key)`
 *  - Issues HMAC-sealed progressive `captureToken` (only hash stored in DB)
 *  - Credits outbound/inbound social attribution (`?ref=lf_...` -> `captured`)
 *  - Atomically increments `growth_venue_demand` & event counters via RPCs
 *  - Dispatches non-blocking saved-link receipt (`sendGrowthCaptureReceipt`)
 *
 * Step 2 (`step: 2`):
 *  - Verified strictly by `captureToken` hash (zero ID enumeration)
 *  - Enriches role, organization/club name, city/state, player/table counts,
 *    max seats, recurring schedule, dealer ambassador code, event date, and preset
 *  - Auto-provisions public `/charity/[slug]` Donor & Table-Sponsor RSVP page
 *    (supporting `'cash_split'` and `'prize_in_kind'` compliance modes)
 *
 * Actions (`action`):
 *  - `'request_commander_demo'`: saves a Club Commander demo request, tells the
 *    owner, and records how that notice went (`commanderDemoRequest.server.mjs`)
 *  - `'record_invite'`: atomic invite counter bump via `fn_growth_increment_event_counters`
 *  - `'rsvp_toggle'`: player switches `'confirmed'` / `'declined'`, auto-promoting
 *    the oldest `'waitlist'` player when a confirmed seat opens
 *  - `'reset_recurring_roster'`: host resets roster `seat_status` for next game night
 *  - `'import_roster'`: 1-click opted-in CSV/paste roster import with DNC filtering
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  ALLOWED_VERTICALS,
  assignAndBalanceMultiTableSeats,
  buildPersonalizedProspectJaqkUrl,
  calculateCharityPlan,
  classifyB2BDomainAndScore,
  classifyEmailDomainTier,
  describeExploredCommanderSurfaces,
  detectEventMonthAndAnniversary,
  evaluateCaptureBotSignals,
  generateCreatorCode,
  generateTableCode,
  isSyntheticDeliverabilityProbeEmail,
  isSyntheticGrowthRecord,
  isSyntheticOrInternalLeadContact,
  normalizeCircuitCode,
  normalizeCommanderDemoSurfaceToken,
  normalizeGrowthLang,
  parseOptedInRosterText,
  rankB2BDomainTier,
  resolveVerticalClubJaqkDemoPath,
  slugifyCharityEvent,
  toDbGrowthRoleType,
  toDbGrowthVertical,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

export {
  buildPersonalizedProspectJaqkUrl,
  describeExploredCommanderSurfaces,
  resolveVerticalClubJaqkDemoPath,
};
import {
  hashHostPin,
  hashProgressiveCaptureToken,
  issueProgressiveCaptureToken,
  keyForSavedContact,
  verifyEventCloneToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import { sendGrowthCaptureReceipt } from '../../../src/lib/growth/growthReceiptDelivery.server.mjs';
import * as growthLifecycleMod from '../../../src/lib/growth/growthEventLifecycle.server.mjs';
import {
  DEMO_TOOL_KEYS,
  readDemoRequest,
  withoutDemoKeys,
} from '../../../src/lib/growth/commanderDemoRequest.mjs';
import { recordCommanderDemoRequest } from '../../../src/lib/growth/commanderDemoRequest.server.mjs';
import { submitToIndexNow } from '../../../src/lib/seo/indexingService.mjs';
import { SHOWN_LISTING_ORIGIN } from '../../../src/lib/growth/publicCharityListings.mjs';

const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';

const {
  broadcastTableWebPush,
  matchVendorRfpProvidersAndAlert,
  sendInstantOwnerWhaleAlert,
} = growthLifecycleMod;

const ALLOWED_ROLES = new Set([
  'host',
  'club_manager',
  'charity_organizer',
  'online_player',
  'table_player',
  'vendor_operator',
  'campus_organizer',
  'bar_league_host',
  'bar_league_director',
  'bar_owner',
  'dealer_ambassador',
  'creator_partner',
  'sponsor',
  'player',
]);

const ALLOWED_RECURRENCE = new Set(['none', 'weekly', 'biweekly', 'monthly']);
const REF_CODE_RE = /^lf_[a-z0-9_-]{4,40}$/i;
const TABLE_CODE_RE = /^[A-Z]{2,4}-[A-Z0-9]{4,16}$/;
const DEALER_CODE_RE = /^(?:DEALER|CREATOR)-[A-Z0-9]{4,16}$/i;
const CREATOR_CODE_RE = /^CREATOR-[A-Z0-9]{4,16}$/i;
const OUTREACH_TRACKING_TOKEN_RE = /^ao_[a-f0-9]{16,64}$/i;
const STRICT_OUTREACH_TOKEN_RE = /^ao_[0-9a-f]{20,40}$/i;
const DEMO_SURFACE_KEY_RE = /^[a-z0-9_-]{1,32}$/;
const MAIL_SCANNER_USER_AGENT_RE =
  /\b(?:Proofpoint|Mimecast|Barracuda|SafeLinks|ATP|URLDefense|TrendMicro|Trend\s*Micro|Symantec|Sophos|FireEye|CheckPoint|Check\s*Point|FortiMail|Cisco|Bitdefender|Forcepoint|MailScanner|SpamAssassin|IronPort|HeadlessChrome|PhantomJS|python-requests|Go-http-client|Apache-HttpClient|facebookexternalhit|Slackbot|Discordbot)\b|\b(?:curl|wget)\//i;

export function classifyOutreachClickRequest(req, queueRow = null, nowMs = Date.now()) {
  const method = String(req?.method || '').trim().toUpperCase();
  if (method === 'HEAD') {
    return { isScannerPrefetch: true, reason: 'head_method' };
  }
  const userAgent = String(
    req?.headers?.['user-agent'] || req?.headers?.['User-Agent'] || ''
  ).trim();
  if (userAgent && MAIL_SCANNER_USER_AGENT_RE.test(userAgent)) {
    return { isScannerPrefetch: true, reason: 'scanner_user_agent' };
  }
  const acceptLang = String(
    req?.headers?.['accept-language'] || req?.headers?.['Accept-Language'] || ''
  ).trim();
  if (!acceptLang && queueRow && typeof queueRow === 'object') {
    const sentCandidates = [
      queueRow.touch3_sent_at,
      queueRow.touch2_sent_at,
      queueRow.touch1_sent_at,
    ]
      .filter(Boolean)
      .map((ts) => Date.parse(String(ts)))
      .filter((ms) => Number.isFinite(ms));
    for (const sentMs of sentCandidates) {
      const elapsedMs = nowMs - sentMs;
      if (elapsedMs >= 0 && elapsedMs < 25_000) {
        return { isScannerPrefetch: true, reason: 'rapid_post_send_no_accept_language' };
      }
    }
  }
  return { isScannerPrefetch: false, reason: 'verified_human_click' };
}

function sanitizeAllowlistedOutreachDestination(rawDest, fallbackUrl = null) {
  const candidates = [rawDest, fallbackUrl, '/commander/demo'];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'string') continue;
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    try {
      const parsed = trimmed.startsWith('/')
        ? new URL(trimmed, 'https://smarter.poker')
        : new URL(trimmed);
      if (
        parsed.origin !== 'https://smarter.poker' &&
        parsed.origin !== 'https://www.smarter.poker' &&
        parsed.origin !== 'https://commander.smarter.poker'
      ) {
        continue;
      }
      if (parsed.pathname.startsWith('//') || parsed.pathname.startsWith('/api/')) continue;
      if (parsed.origin === 'https://commander.smarter.poker') {
        return parsed.href;
      }
      return `${parsed.pathname}${parsed.search}`;
    } catch {
      continue;
    }
  }
  return '/commander/demo';
}

export function enrichOutreachRedirectDestination(destUrl, qRow = null, outreachToken = '') {
  if (typeof destUrl !== 'string' || !destUrl.trim()) {
    return '/commander/demo';
  }
  const trimmed = destUrl.trim();
  const isRelative = trimmed.startsWith('/') && !trimmed.startsWith('//');
  let parsed;
  try {
    parsed = isRelative ? new URL(trimmed, 'https://smarter.poker') : new URL(trimmed);
  } catch {
    return trimmed;
  }

  if (parsed.pathname.startsWith('//') || parsed.pathname.startsWith('/api/')) {
    return trimmed;
  }

  if (isRelative) {
    if (!/^\/(?:commander|start|club-commander)(?:\/|$)/i.test(parsed.pathname)) {
      return trimmed;
    }
  } else {
    const host = parsed.hostname.toLowerCase();
    const isAllowlistedHost =
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      (host === 'smarter.poker' ||
        host === 'www.smarter.poker' ||
        host === 'commander.smarter.poker');
    if (!isAllowlistedHost) {
      return trimmed;
    }
  }

  const meta =
    qRow?.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
      ? qRow.metadata
      : {};
  const token = String(outreachToken || qRow?.tracking_token || '').trim();
  const org = String(
    qRow?.organization_name ||
      qRow?.organizationName ||
      meta.organizationName ||
      meta.organization_name ||
      ''
  )
    .trim()
    .slice(0, 80);
  const city = String(qRow?.city || meta.city || '')
    .trim()
    .slice(0, 50);
  const state = String(qRow?.state || meta.state || '')
    .trim()
    .slice(0, 16);
  const rawVenueId = qRow?.venue_id ?? qRow?.venueId ?? meta.venueId ?? meta.venue_id ?? null;
  const cleanVenueId =
    rawVenueId !== null && rawVenueId !== undefined ? String(rawVenueId).trim() : '';
  const rawTables = Number(
    qRow?.poker_tables ??
      qRow?.pokerTables ??
      qRow?.tables ??
      meta.pokerTables ??
      meta.poker_tables ??
      meta.tables ??
      meta.tableCount ??
      0
  );

  if (org && !parsed.searchParams.get('org')) {
    parsed.searchParams.set('org', org);
  }
  if (city && !parsed.searchParams.get('city')) {
    parsed.searchParams.set('city', city);
  }
  if (state && !parsed.searchParams.get('state')) {
    parsed.searchParams.set('state', state);
  }
  if (cleanVenueId && cleanVenueId !== '0' && !parsed.searchParams.get('venueId')) {
    parsed.searchParams.set('venueId', cleanVenueId);
  }
  if (Number.isFinite(rawTables) && rawTables > 0 && !parsed.searchParams.get('tables')) {
    parsed.searchParams.set('tables', String(Math.round(rawTables)));
  }
  if (token && !parsed.searchParams.get('outreach')) {
    parsed.searchParams.set('outreach', token);
  }

  return isRelative ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.href;
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NATIVE_CAPTURED_TRIAGE_STATUSES = [
  'new',
  'contacted',
  'vip_starred',
  'snooze_7d',
  'snoozed',
  'converted',
  'suppressed',
];
const PROTECTED_STEP1_TOOL_KEYS = [
  'verticalSubtype',
  'roleSubtype',
  'emailDomain',
  'b2bDomainTier',
  'whaleScore',
  'matchedVenueId',
  'matchedVenueName',
  'creatorCode',
  'creatorReferralCode',
  'firstTouchUtm',
  'ownerAlertedAt',
  'reengageAlertedAt',
  'lastReengagedAt',
  'reengageCount',
  ...DEMO_TOOL_KEYS,
  'demoLaunchedAt',
  'demoLaunchedAlertedAt',
  'hourlyDigestIncludedAt',
  'nurtureD2SentAt',
  'nurtureD7SentAt',
  'guestRecapSentAt',
  'triageStatus',
  'triageSnoozedUntil',
  'mergedIntoLeadId',
  'mergedLeadIds',
  'mergedTableCodes',
  'clockMetadata',
  'hostPin',
  'hostPinHash',
  'assistantPinHash',
  'circuitCode',
  'isPublicLeague',
  'leagueCity',
  'leagueState',
  'qualifyingSpots',
  'championshipDate',
  'targetRaiseDollars',
  'requestVendorRfp',
  'rfpTablesCount',
  'rfpDealersCount',
  'vendorRfpNotes',
  'tablesNeeded',
  'dealersNeeded',
  'vendorRfpAlertedAt',
  'inboundSmsReplies',
  'inboundEmailReplies',
  'outboundFollowups',
  'onlineWarmupClubUrl',
  'guestSponsorPledges',
  'isSyntheticProbe',
  'customMirrorRequestedAt',
  'trialProvisionedAt',
  'provisionedVenueId',
  'lastReplyIntent',
  'smartReplyDraft',
  'referredManagerEmail',
  'warmupOrigin',
  'vip_starred',
  'bookedSetupSlot',
  'setupCallBookedAt',
  'whisperCallbackRequestedAt',
  'callbackPhoneE164',
  'ref_player',
  'refPlayer',
  'ref_handle',
  'refHandle',
  'playerHostBountyVerifiedAt',
  'playerHostBountyReferrerId',
  'playerHostBountyDistinctPlayers',
  'postGalaSaveTheDateSentAt',
  'receiptSentByTool',
  'lastReceiptSourceTool',
];

const GENERIC_REF_PLAYER_PLACEHOLDERS = new Set([
  'player',
  'guest',
  'anonymous',
  'user',
  'null',
  'undefined',
  'none',
]);

const ORGANIZER_CALCULATOR_TOOLS = new Set([
  'blind-structure-calculator',
  'payout-calculator',
  'chop-calculator',
]);

const ORGANIZER_ROLE_BY_VERTICAL = Object.freeze({
  poker_clubs: 'club_manager',
  home_games: 'host',
  charities: 'charity_organizer',
  bar_leagues: 'bar_league_host',
  creators: 'creator_partner',
  casino_vendors: 'vendor_operator',
  college_corporate: 'campus_organizer',
});

function buildCalculatorLiveClockSeed(toolConfig, { expectedPlayersVal = null, maxSeats = 9 } = {}) {
  if (!toolConfig || typeof toolConfig !== 'object' || Array.isArray(toolConfig)) return null;
  const srcTool = typeof toolConfig.sourceTool === 'string' ? toolConfig.sourceTool.trim().toLowerCase() : '';
  if (!ORGANIZER_CALCULATOR_TOOLS.has(srcTool)) return null;

  const rawBlinds = Array.isArray(toolConfig.blindSchedule)
    ? toolConfig.blindSchedule
    : Array.isArray(toolConfig.blindLevels)
      ? toolConfig.blindLevels
      : null;
  const blindStructure = rawBlinds
    ? rawBlinds
        .filter((lvl) => lvl && typeof lvl === 'object')
        .slice(0, 40)
        .map((lvl, idx) => ({
          level: cleanInt(lvl.level, 1, 100) || idx + 1,
          smallBlind: cleanInt(lvl.smallBlind ?? lvl.sb, 1, 10000000) || 25,
          bigBlind: cleanInt(lvl.bigBlind ?? lvl.bb, 1, 20000000) || 50,
          ante: cleanInt(lvl.ante, 0, 20000000) || 0,
          minutes: cleanInt(lvl.minutes ?? toolConfig.levelMinutes, 1, 240) || 20,
        }))
    : null;

  const rawPayouts = Array.isArray(toolConfig.payoutSchedule)
    ? toolConfig.payoutSchedule
    : Array.isArray(toolConfig.payoutStructure)
      ? toolConfig.payoutStructure
      : null;
  const payoutStructure = rawPayouts
    ? rawPayouts
        .filter((p) => p && typeof p === 'object' && !p.__clockMeta)
        .slice(0, 24)
        .map((p, idx) => ({
          place: cleanInt(p.place ?? p.seat, 1, 100) || idx + 1,
          pct: cleanInt(p.pct ?? p.sharePct, 0, 100) ?? 0,
          amount: cleanInt(p.amount ?? p.payoutDollars ?? p.icmChop, 0, 100000000) ?? 0,
        }))
    : null;

  const levelMins =
    cleanInt(toolConfig.levelMinutes ?? blindStructure?.[0]?.minutes, 1, 240) || 20;
  const totalEntrants =
    cleanInt(
      expectedPlayersVal ??
        toolConfig.expectedPlayers ??
        toolConfig.players ??
        toolConfig.entries ??
        toolConfig.playerCount,
      2,
      100000
    ) || maxSeats || 9;

  return {
    current_level: 1,
    remaining_seconds: levelMins * 60,
    is_paused: true,
    total_entrants: totalEntrants,
    players_remaining: totalEntrants,
    max_seats: Math.max(maxSeats || 9, Math.min(2000, totalEntrants)),
    ...(blindStructure && blindStructure.length > 0 ? { blind_structure: blindStructure } : {}),
    ...(payoutStructure && payoutStructure.length > 0 ? { payout_structure: payoutStructure } : {}),
  };
}

export function cleanRefPlayerToken(rawVal) {
  if (typeof rawVal !== 'string' && typeof rawVal !== 'number') return null;
  const trimmed = String(rawVal)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[@'’‘()#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 64) return null;
  if (GENERIC_REF_PLAYER_PLACEHOLDERS.has(trimmed.toLowerCase())) return null;
  if (!/^[A-Za-z0-9_.-]+(?: [A-Za-z0-9_.-]+)*$/.test(trimmed)) return null;
  return trimmed;
}

export function extractCaptureRefPlayerAndHandle(body = {}, incomingTc = {}) {
  let rawPlayer =
    body?.refPlayer ??
    body?.ref_player ??
    incomingTc?.refPlayer ??
    incomingTc?.ref_player ??
    null;
  let rawHandle =
    body?.refHandle ??
    body?.ref_handle ??
    incomingTc?.refHandle ??
    incomingTc?.ref_handle ??
    null;

  if ((!rawPlayer || !rawHandle) && typeof body?.landingPath === 'string' && body.landingPath.includes('?')) {
    try {
      const parsedUrl = new URL(
        body.landingPath.startsWith('http')
          ? body.landingPath
          : `https://smarter.poker${body.landingPath.startsWith('/') ? '' : '/'}${body.landingPath}`
      );
      if (!rawPlayer) {
        rawPlayer = parsedUrl.searchParams.get('ref_player') || parsedUrl.searchParams.get('refPlayer');
      }
      if (!rawHandle) {
        rawHandle = parsedUrl.searchParams.get('ref_handle') || parsedUrl.searchParams.get('refHandle');
      }
    } catch {
      /* ignore malformed landingPath */
    }
  }

  return {
    refPlayer: cleanRefPlayerToken(rawPlayer),
    refHandle: cleanRefPlayerToken(rawHandle),
  };
}

function sanitizeCaptureSponsorBanners(rawList) {
  if (!Array.isArray(rawList)) return null;
  const cleaned = rawList
    .slice(0, 20)
    .map((item, idx) => {
      if (typeof item === 'string') {
        const strName = cleanStr(item, 100);
        if (!strName) return null;
        return {
          id: `sp_${idx + 1}`,
          name: strName,
          businessName: strName,
          tier: 'Table Sponsor',
          tagline: null,
          tableNumber: idx + 1,
        };
      }
      if (!item || typeof item !== 'object') return null;
      const businessName = cleanStr(
        item.businessName || item.name || item.companyName || item.sponsorName || item.displayName,
        100
      );
      if (!businessName) return null;
      const rawId = cleanStr(String(item.id || ''), 64);
      const id = (rawId ? rawId.replace(/[^A-Za-z0-9_:-]/g, '') : '') || `sp_${idx + 1}`;
      const tier = cleanStr(item.tier || item.tierLabel, 60) || 'Table Sponsor';
      return {
        id,
        name: businessName,
        businessName,
        tier,
        tagline: cleanStr(item.tagline || item.subtitle || item.item, 140) || null,
        tableNumber: cleanInt(item.tableNumber ?? item.table_number, 1, 500) || idx + 1,
      };
    })
    .filter(Boolean);
  return cleaned.length > 0 ? cleaned : null;
}

export function extractOutreachCookieToken(req) {
  const rawCookie = String(req?.headers?.cookie || req?.headers?.Cookie || '');
  if (!rawCookie) return '';
  for (const part of rawCookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== 'sp_jaqk_outreach') continue;
    try {
      const val = decodeURIComponent(part.slice(eq + 1).trim());
      if (OUTREACH_TRACKING_TOKEN_RE.test(val)) return val;
    } catch {
      /* ignore malformed cookie */
    }
  }
  return '';
}

export function normalizeUsCallbackPhoneE164(rawPhone) {
  if (typeof rawPhone !== 'string') return null;
  const trimmed = rawPhone.trim();
  if (!trimmed) return null;
  if (/^\+[1-9]\d{9,14}$/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10 && /^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('1') && /^[2-9]\d{2}[2-9]\d{6}$/.test(digits.slice(1))) {
    return `+${digits}`;
  }
  return null;
}

export function getCentralHour(nowDate = new Date()) {
  const targetDate =
    nowDate && typeof nowDate.getTime === 'function' ? nowDate : new Date(nowDate || Date.now());
  try {
    const raw = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: 'numeric',
      hour12: false,
    }).format(targetDate);
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 12;
    return parsed === 24 ? 0 : parsed;
  } catch {
    return targetDate.getUTCHours();
  }
}

export function isCentralWhisperWindowOpen(nowDate = new Date()) {
  const hour = getCentralHour(nowDate);
  return hour >= 9 && hour <= 20;
}

export function initiateTwilioWhisperBridgeCall(options = {}) {
  if (typeof growthLifecycleMod.initiateTwilioWhisperBridgeCall === 'function') {
    return growthLifecycleMod.initiateTwilioWhisperBridgeCall(options);
  }
  return Promise.resolve({ initiated: false, reason: 'unavailable' });
}

function toIcsUtcStamp(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const safe = Number.isFinite(d.getTime()) ? d : new Date();
  return safe
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(raw) {
  return String(raw ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function buildCommanderSetupCallIcs({
  uid = '',
  slotIso = '',
  durationMinutes = 15,
  organizationName = 'Poker Room',
  attendeeEmail = '',
  timezone = 'America/Chicago',
  notes = '',
  jaqkDemoUrl = 'https://commander.smarter.poker/commander/tables?demo=jaqk&fast=1&role=owner',
  nowIso = new Date().toISOString(),
} = {}) {
  const startDate = new Date(slotIso);
  const validStart = Number.isFinite(startDate.getTime())
    ? startDate
    : new Date(Date.now() + 24 * 3600 * 1000);
  const durMs = Math.max(5, Math.min(120, Number(durationMinutes) || 15)) * 60 * 1000;
  const endDate = new Date(validStart.getTime() + durMs);
  const cleanOrg = String(organizationName || 'Poker Room').replace(/[\u2013\u2014]/g, '-').trim() || 'Poker Room';
  const resolvedUid =
    String(uid || '').trim() ||
    `commander-setup-${validStart.getTime()}-${cleanOrg.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 18) || 'room'}@smarter.poker`;

  const descParts = [
    `15-Minute Club Commander Live Floor Setup Call for ${cleanOrg}.`,
    `Prospect Timezone: ${timezone || 'America/Chicago'}`,
    notes ? `Current Floor Stack / Notes: ${String(notes).trim()}` : null,
    `Explore Live 24/7 Club JAQK Floor Anytime: ${jaqkDemoUrl}`,
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smarter.Poker//Club Commander 15-Min Setup Call//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(resolvedUid)}`,
    `DTSTAMP:${toIcsUtcStamp(nowIso)}`,
    `DTSTART:${toIcsUtcStamp(validStart)}`,
    `DTEND:${toIcsUtcStamp(endDate)}`,
    `SUMMARY:${escapeIcsText(`Club Commander 15-Min Setup Call - ${cleanOrg}`)}`,
    `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
    `LOCATION:${escapeIcsText(jaqkDemoUrl)}`,
    'ORGANIZER;CN=Dan at Smarter.Poker:mailto:organizers@smarter.poker',
    ...(attendeeEmail && attendeeEmail.includes('@')
      ? [`ATTENDEE;CN=${escapeIcsText(cleanOrg)};RSVP=TRUE:mailto:${attendeeEmail.trim().toLowerCase()}`]
      : []),
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

async function findMatchingAutoOutreachRow(adm, { outreachToken = '', email = '' } = {}) {
  if (!adm || typeof adm.from !== 'function') return null;
  const cols =
    'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, venue_id, captured_lead_id, city, state, outreach_status, metadata';
  const cleanTok = String(outreachToken || '').trim();
  if (OUTREACH_TRACKING_TOKEN_RE.test(cleanTok)) {
    try {
      const { data: tokRows, error: tokErr } = await adm
        .from('growth_auto_outreach_queue')
        .select(cols)
        .eq('tracking_token', cleanTok)
        .limit(1);
      if (!tokErr && Array.isArray(tokRows) && tokRows[0]) return tokRows[0];
    } catch {
      /* continue to email lookup */
    }
  }
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (cleanEmail && cleanEmail.includes('@')) {
    try {
      const { data: emRows, error: emErr } = await adm
        .from('growth_auto_outreach_queue')
        .select(cols)
        .eq('prospect_email', cleanEmail)
        .order('updated_at', { ascending: false })
        .limit(1);
      if (!emErr && Array.isArray(emRows) && emRows[0]) return emRows[0];
    } catch {
      /* fail-soft */
    }
  }
  return null;
}

async function dispatchDirectOwnerPushAndBell(
  adm,
  { title, message, link = '/admin/growth-leads?tab=captured', data = {}, leadRow = null, reason = 'hot_setup_action', demoRequest = null } = {}
) {
  if (!adm || typeof adm.from !== 'function') return null;
  if (typeof growthLifecycleMod.notifyOwnerHotSetupAction === 'function') {
    return await Promise.resolve(
      growthLifecycleMod.notifyOwnerHotSetupAction(adm, {
        title,
        message,
        link,
        data,
        leadRow,
        reason,
        demoRequest,
      })
    ).catch(() => null);
  }
  const notifyHighValueFn =
    growthLifecycleMod.notifyOwnerOnHighValueLead || sendInstantOwnerWhaleAlert;
  if (leadRow && typeof notifyHighValueFn === 'function' && !isSyntheticGrowthRecord(leadRow)) {
    return await Promise.resolve(notifyHighValueFn(adm, leadRow, { reason, demoRequest })).catch(() => null);
  }
  return null;
}

/** A prospect we wrote to has asked for us: stop the follow-up emails and note why. Never blocks the request. */
async function markOutreachProspectAsked(adm, { req, body, email, phoneE164 = null, leadId, metadata }) {
  try {
    const qRow = await findMatchingAutoOutreachRow(adm, {
      outreachToken:
        String(body.outreachToken || body.outreach || body.trackingToken || '').trim() ||
        extractOutreachCookieToken(req),
      email: email || '',
    });
    if (!qRow) return;
    const previous =
      qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata) ? qRow.metadata : {};
    const { error } = await adm
      .from('growth_auto_outreach_queue')
      .update({
        outreach_status: qRow.outreach_status === 'converted' ? 'converted' : 'claimed',
        next_touch_after: null,
        ...(phoneE164 && !qRow.prospect_phone ? { prospect_phone: phoneE164 } : {}),
        ...(leadId && !qRow.captured_lead_id ? { captured_lead_id: leadId } : {}),
        metadata: { ...previous, ...metadata },
        updated_at: new Date().toISOString(),
      })
      .eq('id', qRow.id)
      .select('id');
    if (error) throw new Error('Outreach Prospect Could Not Be Marked');
  } catch (err) {
    try { reportApiError(err, req); } catch { /* the request itself is already saved */ }
  }
}

async function isContactSuppressed(adm, { email = null, phoneE164 = null } = {}, { whenUnread = false } = {}) {
  if (!adm || typeof adm.from !== 'function') return false;
  const cleanEmail = email ? String(email).trim().toLowerCase() : null;
  const cleanPhone = phoneE164 ? String(phoneE164).trim() : null;
  const checkValues = [cleanEmail, cleanPhone].filter(Boolean).slice(0, 2);
  if (checkValues.length === 0) return false;
  const { data: supRows, error: supErr } = await adm
    .from('growth_suppressions')
    .select('id')
    // in-list: bounded max 2 normalized email/phone values
    .in('normalized_value', checkValues.slice(0, 2))
    .limit(1);
  if (supErr) return whenUnread;
  return Array.isArray(supRows) && supRows.length > 0;
}

function cleanStr(val, max = 160) {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function cleanInt(val, min, max) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanDealerCode(val) {
  const raw = String(val || '').trim().toUpperCase();
  return DEALER_CODE_RE.test(raw) ? raw : null;
}

function cleanCreatorCode(val) {
  const raw = String(val || '').trim().toUpperCase();
  return CREATOR_CODE_RE.test(raw) ? raw : null;
}

function sanitizeIlikeToken(raw) {
  return String(raw || '')
    .replace(/[%_,()'"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

async function resolveAuthenticatedCaptureUser(req, adm) {
  const authHeader = req?.headers?.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) return null;
  const jwt = authHeader.slice(7).trim();
  if (jwt.length < 20 || typeof adm?.auth?.getUser !== 'function') return null;
  try {
    const { data, error } = await adm.auth.getUser(jwt);
    if (!error && data?.user?.id) return data.user;
    return null;
  } catch {
    return null;
  }
}

async function matchPokerVenueForLead(adm, { organizationName, venueSlug, venueName, city, state }) {
  try {
    const cleanSlug = sanitizeIlikeToken(venueSlug).toLowerCase();
    if (cleanSlug) {
      const { data: slugRows, error: slugErr } = await adm
        .from('poker_venues')
        .select('id, name, slug, city, state')
        .eq('is_active', true)
        .eq('slug', cleanSlug)
        .limit(1);
      if (!slugErr && Array.isArray(slugRows) && slugRows.length > 0) {
        return slugRows[0];
      }
    }

    const nameToken = sanitizeIlikeToken(venueName || organizationName);
    if (nameToken.length < 3) return null;

    let q = adm
      .from('poker_venues')
      .select('id, name, slug, city, state')
      .eq('is_active', true)
      .ilike('name', `%${nameToken}%`)
      .limit(5);

    const stateToken = sanitizeIlikeToken(state).toUpperCase();
    if (/^[A-Z]{2}$/.test(stateToken)) {
      q = q.eq('state', stateToken);
    }

    const { data: candidates, error: candErr } = await q;
    if (candErr || !Array.isArray(candidates) || candidates.length === 0) return null;

    const cityLower = sanitizeIlikeToken(city).toLowerCase();
    if (cityLower) {
      const exactCity = candidates.find(
        (v) => String(v.city || '').trim().toLowerCase() === cityLower
      );
      if (exactCity) return exactCity;
    }
    return candidates[0];
  } catch {
    return null;
  }
}

async function ensureCreatorPartnerCardForUser(adm, { userId, displayName, city, state, preferredCode }) {
  if (!userId) return preferredCode || generateCreatorCode();
  try {
    const { data: existing, error: exErr } = await adm
      .from('growth_dealer_ambassadors')
      .select('id, dealer_code')
      .eq('user_id', userId)
      .maybeSingle();
    if (!exErr && existing?.dealer_code) {
      return existing.dealer_code;
    }
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const candidate = attempt === 0 && CREATOR_CODE_RE.test(preferredCode || '')
        ? preferredCode
        : generateCreatorCode();
      const { data: ins, error: insErr } = await adm
        .from('growth_dealer_ambassadors')
        .insert({
          dealer_code: candidate,
          user_id: userId,
          display_name: cleanStr(displayName, 80) || 'Smarter.Poker Creator Partner',
          home_city: cleanStr(city, 80),
          home_state: cleanStr(state, 32),
        })
        .select('dealer_code')
        .maybeSingle();
      if (!insErr && ins?.dealer_code) return ins.dealer_code;
    }
  } catch {
    /* fail-soft creator card mint */
  }
  return preferredCode || generateCreatorCode();
}

function cleanPrizeMode(val) {
  return val === 'prize_in_kind' ? 'prize_in_kind' : 'cash_split';
}

function slugifyDemandToken(raw, fallback = 'general') {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return clean || fallback;
}

async function incrementVenueDemand(adm, { venueSlug, venueName, city, state }) {
  const cleanCity = cleanStr(city, 80);
  const cleanSlug = cleanStr(venueSlug, 120);
  if (!cleanCity && !cleanSlug) return null;
  const cleanState = cleanStr(state, 32);
  const citySlug = slugifyDemandToken(cleanCity || venueName, 'general');

  const venueKey = cleanSlug
    ? `venue:${cleanSlug.toLowerCase()}`
    : `city:${citySlug}:${(cleanState || 'us').toLowerCase()}`;

  const { data, error } = await adm.rpc('fn_growth_increment_venue_demand', {
    p_venue_key: venueKey,
    p_venue_slug: cleanSlug,
    p_venue_name: cleanStr(venueName, 140),
    p_city: cleanCity || 'Local Area',
    p_state: cleanState,
  });

  if (error || !data) return null;
  return data;
}

function resolveMaxPerTable(hostMaxSeats) {
  const n = Number(hostMaxSeats);
  if (Number.isFinite(n) && n >= 2 && n <= 10) return Math.round(n);
  return 9;
}

async function computeAndPersistBalancedSeat(
  adm,
  {
    parentTableCode,
    excludeLeadId = null,
    playerKey,
    displayName,
    hostMaxSeats = 9,
    persistTargetLeadId = null,
  }
) {
  if (!parentTableCode || !playerKey) {
    return { assignedTableNumber: null, assignedSeatNumber: null, balance: null };
  }
  const maxPerTable = resolveMaxPerTable(hostMaxSeats);
  const { data: confirmedRows, error: confRowsErr } = await adm
    .from('growth_captured_leads')
    .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
    .eq('parent_table_code', parentTableCode)
    .eq('seat_status', 'confirmed')
    .order('created_at', { ascending: true })
    .limit(500);

  if (confRowsErr) {
    return { assignedTableNumber: 1, assignedSeatNumber: 1, balance: null };
  }

  const peers = (Array.isArray(confirmedRows) ? confirmedRows : []).filter(
    (r) => r?.id && r.id !== excludeLeadId
  );

  let runningAssignments = [];
  const rowByKey = new Map();
  for (const peer of peers) {
    const pKey = String(peer.contact_key || peer.id).trim().toLowerCase();
    rowByKey.set(pKey, peer);
    if (peer.assigned_table_number && peer.assigned_seat_number) {
      runningAssignments.push({
        playerKey: pKey,
        displayName: peer.display_name || 'Player',
        tableNumber: peer.assigned_table_number,
        seatNumber: peer.assigned_seat_number,
      });
    } else {
      const seeded = assignAndBalanceMultiTableSeats({
        existingAssignments: runningAssignments,
        newPlayer: { playerKey: pKey, displayName: peer.display_name || 'Player' },
        maxPerTable,
      });
      runningAssignments = seeded.assignments;
    }
  }

  const normNewKey = String(playerKey).trim().toLowerCase();
  const balance = assignAndBalanceMultiTableSeats({
    existingAssignments: runningAssignments,
    newPlayer: { playerKey: normNewKey, displayName: displayName || 'Player' },
    maxPerTable,
  });

  const assignedTableNumber = balance.newlySeated?.tableNumber ?? 1;
  const assignedSeatNumber = balance.newlySeated?.seatNumber ?? 1;
  const nowIso = new Date().toISOString();

  // Persist any rebalanced peer moves so growth_captured_leads stays in sync
  for (const finalSeat of balance.assignments) {
    const peer = rowByKey.get(finalSeat.playerKey);
    if (
      peer &&
      (peer.assigned_table_number !== finalSeat.tableNumber ||
        peer.assigned_seat_number !== finalSeat.seatNumber)
    ) {
      const { data: peerUpd, error: peerErr } = await adm
        .from('growth_captured_leads')
        .update({
          assigned_table_number: finalSeat.tableNumber,
          assigned_seat_number: finalSeat.seatNumber,
          updated_at: nowIso,
        })
        .eq('id', peer.id)
        .select('id');
      if (peerErr) void peerUpd;
    }
  }

  if (persistTargetLeadId) {
    const { data: selfUpd, error: selfErr } = await adm
      .from('growth_captured_leads')
      .update({
        assigned_table_number: assignedTableNumber,
        assigned_seat_number: assignedSeatNumber,
        updated_at: nowIso,
      })
      .eq('id', persistTargetLeadId)
      .select('id');
    if (selfErr) void selfUpd;
  }

  return { assignedTableNumber, assignedSeatNumber, balance };
}

async function promoteOldestWaitlistPlayer(adm, tableCode, hostMaxSeats = 9) {
  if (!tableCode) return null;
  const { data: candidate, error: candErr } = await adm
    .from('growth_captured_leads')
    .select('id, table_code, contact_key, display_name')
    .eq('parent_table_code', tableCode)
    .eq('seat_status', 'waitlist')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (candErr || !candidate?.id) return null;

  const { data: promoted, error: promErr } = await adm
    .from('growth_captured_leads')
    .update({
      seat_status: 'confirmed',
      updated_at: new Date().toISOString(),
    })
    .eq('id', candidate.id)
    .eq('seat_status', 'waitlist')
    .select('id, table_code, seat_status, contact_key, display_name')
    .maybeSingle();

  if (promErr || !promoted) return null;

  const seatDraw = await computeAndPersistBalancedSeat(adm, {
    parentTableCode: tableCode,
    excludeLeadId: promoted.id,
    playerKey: promoted.contact_key || promoted.id,
    displayName: promoted.display_name || 'Player',
    hostMaxSeats,
    persistTargetLeadId: promoted.id,
  });

  await broadcastTableWebPush(adm, tableCode, {
    title: `Seat Open At Table ${tableCode}`,
    body: `${promoted.display_name || 'Waitlisted Player'} Promoted To Table ${seatDraw.assignedTableNumber || 1}, Seat ${seatDraw.assignedSeatNumber || 1}.`,
    url: `/table-scan/${encodeURIComponent(tableCode)}`,
    tag: `waitlist-promoted-${tableCode}`,
    data: {
      promotedLeadId: promoted.id,
      assignedTableNumber: seatDraw.assignedTableNumber,
      assignedSeatNumber: seatDraw.assignedSeatNumber,
    },
  }).catch(() => null);

  return {
    ...promoted,
    assigned_table_number: seatDraw.assignedTableNumber,
    assigned_seat_number: seatDraw.assignedSeatNumber,
  };
}

// Mail security gateways open every link within moments of delivery. Those
// opens are not interest: they must not star a lead, alert the owner or stop
// the follow-up. The visitor is still redirected normally.
export const OUTREACH_SCANNER_WINDOW_MS = 3 * 60 * 1000;
export function isLikelyMailScannerClick(row, nowMs = Date.now()) {
  const sentMs = Date.parse(
    row?.touch3_sent_at || row?.touch2_sent_at || row?.touch1_sent_at || ''
  );
  return Number.isFinite(sentMs) && nowMs - sentMs < OUTREACH_SCANNER_WINDOW_MS;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'GET, POST');

  if (req.method === 'GET' || (req.method === 'HEAD' && req.query?.outreach)) {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    // Phase 12, 13 & 17: 1-Click Tracked Autonomous Outreach Click -> Scanner-Only Click State Isolation + Hot Lead Promotion
    const rawOutreachToken = String(req.query?.outreach || '').trim();
    if (rawOutreachToken) {
      if (!OUTREACH_TRACKING_TOKEN_RE.test(rawOutreachToken)) {
        res.writeHead(302, { Location: '/commander/demo' });
        return res.end();
      }
      let redirectDest = enrichOutreachRedirectDestination(
        sanitizeAllowlistedOutreachDestination(req.query?.dest, null),
        null,
        rawOutreachToken
      );
      try {
        const adm = getServiceSupabase();
        if (adm) {
          const nowMs = Date.now();
          const nowIso = new Date(nowMs).toISOString();
          const { data: qRows } = await adm
            .from('growth_auto_outreach_queue')
            .select(
              'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, series_id, venue_id, city, state, prebuilt_asset_url, demo_url, captured_lead_id, social_lead_id, outreach_status, click_count, human_click_count, scanner_prefetch_count, metadata, touch3_sent_at, next_touch_after, first_clicked_at, touch1_sent_at, touch2_sent_at'
            )
            .eq('tracking_token', rawOutreachToken)
            .limit(1);
          const qRow = Array.isArray(qRows) ? qRows[0] || null : null;
          if (qRow) {
            const rawDestQuery =
              typeof req.query?.dest === 'string' ? req.query.dest.trim() : '';
            const sanitizedExplicitDest = rawDestQuery
              ? sanitizeAllowlistedOutreachDestination(rawDestQuery, null)
              : '';
            let explicitDestPathname = '/commander/demo';
            if (sanitizedExplicitDest) {
              try {
                explicitDestPathname = new URL(
                  sanitizedExplicitDest,
                  'https://smarter.poker'
                ).pathname;
              } catch {
                explicitDestPathname = '/commander/demo';
              }
            }
            const hasExplicitNonDefaultDest =
              Boolean(rawDestQuery) && explicitDestPathname !== '/commander/demo';
            const verticalMatchedPath = resolveVerticalClubJaqkDemoPath(qRow.vertical, {
              orgName: qRow.organization_name || '',
              outreachToken: rawOutreachToken,
              sourceType: qRow.source_type || '',
              seriesId: qRow.series_id ?? null,
            });
            const resolvedTargetDest = hasExplicitNonDefaultDest
              ? sanitizedExplicitDest
              : verticalMatchedPath;
            redirectDest = enrichOutreachRedirectDestination(
              resolvedTargetDest,
              qRow,
              rawOutreachToken
            );
          }
          if (qRow && isLikelyMailScannerClick(qRow)) {
            await Promise.resolve(
              adm
                .from('growth_auto_outreach_queue')
                .update({
                  click_count: Math.max(0, Number(qRow.click_count || 0)) + 1,
                  scanner_prefetch_count:
                    Math.max(0, Number(qRow.scanner_prefetch_count || 0)) + 1,
                  updated_at: nowIso,
                })
                .eq('id', qRow.id)
                .select('id')
            ).catch(() => null);
          } else if (qRow) {
            const clickClass = classifyOutreachClickRequest(req, qRow, nowMs);
            if (clickClass.isScannerPrefetch) {
              // Scanner-only prefetch: increment click_count & scanner_prefetch_count WITHOUT
              // changing outreach_status to 'clicked' and WITHOUT nulling next_touch_after!
              await Promise.resolve(
                adm
                  .from('growth_auto_outreach_queue')
                  .update({
                    click_count: Math.max(0, Number(qRow.click_count || 0)) + 1,
                    scanner_prefetch_count:
                      Math.max(0, Number(qRow.scanner_prefetch_count || 0)) + 1,
                    updated_at: nowIso,
                  })
                  .eq('id', qRow.id)
                  .select('id')
              ).catch(() => null);
            } else {
              if (typeof res.setHeader === 'function') {
                const reqHost = String(req.headers?.host || '')
                  .toLowerCase()
                  .replace(/:\d+$/, '');
                const cookieDomainAttrs = reqHost.endsWith('smarter.poker')
                  ? '; Domain=.smarter.poker; Secure'
                  : '';
                res.setHeader(
                  'Set-Cookie',
                  `sp_jaqk_outreach=${encodeURIComponent(rawOutreachToken)}; Path=/; Max-Age=604800; SameSite=Lax${cookieDomainAttrs}`
                );
              }

              const prevHumanClicks = Math.max(0, Number(qRow.human_click_count || 0));
              const nextHumanClickCount = prevHumanClicks + 1;
              const isFirstHumanClick = prevHumanClicks === 0;
              const currentStatus = String(qRow.outreach_status || '').trim().toLowerCase();
              const canTransitionToClicked =
                nextHumanClickCount >= 1 &&
                ['queued', 'touch1_sent', 'touch2_sent', 'touch3_sent', 'clicked'].includes(
                  currentStatus
                );
              const nextStatus = ['replied', 'claimed', 'converted'].includes(currentStatus)
                ? qRow.outreach_status
                : canTransitionToClicked
                  ? 'clicked'
                  : qRow.outreach_status;

              await Promise.resolve(
                adm
                  .from('growth_auto_outreach_queue')
                  .update({
                    outreach_status: nextStatus,
                    click_count: Math.max(0, Number(qRow.click_count || 0)) + 1,
                    human_click_count: nextHumanClickCount,
                    ...(isFirstHumanClick || !qRow.first_clicked_at
                      ? { first_clicked_at: qRow.first_clicked_at || nowIso }
                      : {}),
                    last_clicked_at: nowIso,
                    ...(canTransitionToClicked ? { next_touch_after: null } : {}),
                    updated_at: nowIso,
                  })
                  .eq('id', qRow.id)
                  .select('id')
              ).catch(() => null);

              if (qRow.social_lead_id) {
                await Promise.resolve(
                  adm
                    .from('growth_social_leads')
                    .update({ status: 'clicked', clicked_at: nowIso, updated_at: nowIso })
                    .eq('id', qRow.social_lead_id)
                    .select('id')
                ).catch(() => null);
              }

              if (qRow.captured_lead_id) {
                const { data: capRows } = await adm
                  .from('growth_captured_leads')
                  .select(
                    'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, whale_score, triage_status, tool_config'
                  )
                  .eq('id', qRow.captured_lead_id)
                  .limit(1);
                const capLead = Array.isArray(capRows) ? capRows[0] || null : null;
                if (capLead) {
                  const prevTc =
                    capLead.tool_config &&
                    typeof capLead.tool_config === 'object' &&
                    !Array.isArray(capLead.tool_config)
                      ? capLead.tool_config
                      : {};
                  const upgradedWhaleScore = Math.max(88, Number(capLead.whale_score || 82));
                  const nextTriage =
                    capLead.triage_status === 'converted' ? 'converted' : 'vip_starred';
                  const nextTc = {
                    ...prevTc,
                    autoOutreachClickedAt: prevTc.autoOutreachClickedAt || nowIso,
                    lastAutoOutreachClickDest: redirectDest,
                    triageStatus: nextTriage,
                  };
                  await Promise.resolve(
                    adm
                      .from('growth_captured_leads')
                      .update({
                        whale_score: upgradedWhaleScore,
                        triage_status: nextTriage,
                        tool_config: nextTc,
                        updated_at: nowIso,
                      })
                      .eq('id', capLead.id)
                      .select('id')
                  ).catch(() => null);

                  if (isFirstHumanClick && !isSyntheticGrowthRecord(capLead)) {
                    await sendInstantOwnerWhaleAlert(
                      adm,
                      {
                        ...capLead,
                        whale_score: upgradedWhaleScore,
                        tool_config: nextTc,
                      },
                      { reason: 'auto_outreach_clicked' }
                    ).catch(() => null);
                  }
                }
              }
            }
          }
        }
      } catch {
        /* never block prospect navigation if click telemetry fails */
      }
      res.writeHead(302, { Location: redirectDest });
      return res.end();
    }

    const rawCloneCode = String(req.query?.clone || '').trim().toUpperCase();
    const rawCloneToken = String(req.query?.ct || '').trim();
    if (!rawCloneCode || !TABLE_CODE_RE.test(rawCloneCode) || !rawCloneToken) {
      return res.status(400).json({
        error: 'Valid clone Table Code And Signed ct Token Are Required.',
      });
    }
    const verifiedClone = verifyEventCloneToken(rawCloneToken);
    if (!verifiedClone || verifiedClone.tableCode !== rawCloneCode) {
      return res.status(403).json({
        error: 'Invalid Or Expired Event Clone Token.',
        reason: verifiedClone?.reason || 'token_mismatch',
      });
    }

    try {
      const adm = getServiceSupabase();
      if (!adm) {
        return res.status(503).json({ error: 'Database Service Unavailable' });
      }

      const [leadRes, charityRes, clockRes] = await Promise.all([
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_captured_leads')
              .select(
                'table_code, vertical, organization_name, city, state, table_count, expected_players, max_seats, preferred_game, recurrence_rule, recurrence_weekday, step_completed, tool_config'
              )
              .eq('table_code', rawCloneCode)
              .is('parent_table_code', null)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_charity_events')
              .select(
                'table_code, organization_name, event_title, city, state, expected_players, target_raise_dollars, suggested_buyin_dollars, table_sponsor_dollars, cobrand_vendor_name, prize_mode'
              )
              .eq('table_code', rawCloneCode)
              .eq('listing_origin', SHOWN_LISTING_ORIGIN)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            adm
              .from('growth_live_clocks')
              .select(
                'table_code, vertical, event_title, league_city, league_state, cobrand_vendor_name, sponsor_banners'
              )
              .eq('table_code', rawCloneCode)
              .limit(1)
          )
          .catch(() => ({ data: [], error: null })),
      ]);

      const hostLead =
        !leadRes?.error && Array.isArray(leadRes?.data) ? leadRes.data[0] || null : null;
      const charityRow =
        !charityRes?.error && Array.isArray(charityRes?.data)
          ? charityRes.data[0] || null
          : null;
      const clockRow =
        !clockRes?.error && Array.isArray(clockRes?.data) ? clockRes.data[0] || null : null;

      if (!hostLead && !charityRow && !clockRow) {
        return res.status(404).json({ error: 'Source Event Preset Not Found.' });
      }
      if (
        (hostLead && isSyntheticGrowthRecord(hostLead)) ||
        (charityRow && isSyntheticGrowthRecord(charityRow)) ||
        (clockRow && isSyntheticGrowthRecord(clockRow))
      ) {
        return res.status(404).json({ error: 'Source Event Preset Not Found.' });
      }

      const tc =
        hostLead?.tool_config &&
        typeof hostLead.tool_config === 'object' &&
        !Array.isArray(hostLead.tool_config)
          ? hostLead.tool_config
          : {};

      const rawSponsorTiers = Array.isArray(tc.sponsorTiers)
        ? tc.sponsorTiers
        : Array.isArray(clockRow?.sponsor_banners)
          ? clockRow.sponsor_banners
          : [];
      const sanitizedSponsorTiers = rawSponsorTiers
        .filter((s) => s && typeof s === 'object' && !String(s.id || '').startsWith('__'))
        .slice(0, 12)
        .map((s) => ({
          tierLabel: cleanStr(s.tierLabel || s.tier || s.label, 80) || 'Table Sponsor',
          amountDollars: cleanInt(s.amountDollars ?? s.pledgeDollars ?? s.amount, 0, 250000),
        }));

      // Strictly sanitized event preset settings — ZERO host/guest emails, phones, names, or IDs!
      return res.status(200).json({
        ok: true,
        clonedFromTableCode: rawCloneCode,
        preset: {
          vertical:
            tc.verticalSubtype === 'creators'
              ? 'creators'
              : hostLead?.vertical || clockRow?.vertical || (charityRow ? 'charities' : 'home_games'),
          organizationName:
            charityRow?.organization_name || hostLead?.organization_name || null,
          eventTitle:
            charityRow?.event_title || clockRow?.event_title || cleanStr(tc.eventTitle, 160) || null,
          city:
            charityRow?.city || hostLead?.city || clockRow?.league_city || cleanStr(tc.city, 80) || null,
          state:
            charityRow?.state ||
            hostLead?.state ||
            clockRow?.league_state ||
            cleanStr(tc.state, 32) ||
            null,
          tableCount: hostLead?.table_count ?? cleanInt(tc.tableCount, 1, 2000) ?? null,
          expectedPlayers:
            charityRow?.expected_players ??
            hostLead?.expected_players ??
            cleanInt(tc.expectedPlayers, 2, 100000) ??
            null,
          maxSeats: hostLead?.max_seats ?? null,
          preferredGame: hostLead?.preferred_game || null,
          recurrenceRule: hostLead?.recurrence_rule || 'none',
          recurrenceWeekday: hostLead?.recurrence_weekday ?? null,
          cobrandVendorName:
            charityRow?.cobrand_vendor_name ||
            clockRow?.cobrand_vendor_name ||
            cleanStr(tc.cobrandVendorName, 120) ||
            null,
          targetRaiseDollars:
            charityRow?.target_raise_dollars ?? cleanInt(tc.targetRaiseDollars, 0, 50000000) ?? null,
          suggestedBuyinDollars: charityRow?.suggested_buyin_dollars ?? null,
          tableSponsorDollars: charityRow?.table_sponsor_dollars ?? null,
          prizeMode: charityRow?.prize_mode || cleanStr(tc.prizeMode, 32) || 'cash_split',
          sponsorTiers: sanitizedSponsorTiers,
        },
      });
    } catch (err) {
      try {
        reportApiError(err, req);
      } catch {
        /* noop */
      }
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const skipOwnerAlert = Boolean(body.skipOwnerAlert);
    const incomingCaptureToken = body.captureToken || body.leadToken || '';

    // ── Action: Native 15-Min Setup Call Scheduler (`book_commander_setup_call`, Phase 24 Item 12) ──
    if (body.action === 'book_commander_setup_call') {
      if (!applyRateLimit(req, res, { max: 8, windowMs: 600_000, scope: 'commander-demo' })) return;
      const botCheck = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: null,
        email: body.email,
      });
      if (!botCheck.ok) {
        return res.status(400).json({ ok: false, error: botCheck.error, reason: botCheck.reason });
      }

      const contact = validateAndNormalizeContact({
        email: body.email,
        phone: body.phoneE164 || body.phone,
      });
      if (!contact.ok || !contact.email) {
        return res.status(400).json({
          ok: false,
          error: contact.error || 'Enter A Valid Work Or Organizer Email Address.',
          ...(contact.suggestion ? { suggestion: contact.suggestion } : {}),
        });
      }

      const rawSlotIso = cleanStr(body.slotIso || body.setupCallSlotIso, 64);
      const parsedSlotMs = rawSlotIso ? Date.parse(rawSlotIso) : NaN;
      if (!Number.isFinite(parsedSlotMs)) {
        return res.status(400).json({
          ok: false,
          error: 'Select A Valid Setup Call Time Slot (`slotIso`).',
        });
      }
      const normalizedSlotIso = new Date(parsedSlotMs).toISOString();
      const cleanTimezone =
        cleanStr(body.timezone || body.tz || body.prospectTimezone, 64) || 'America/Chicago';
      const slotLabel =
        cleanStr(body.slotLabel || body.preferredSlot, 120) ||
        `${normalizedSlotIso} (${cleanTimezone})`;
      const cleanOrg =
        cleanStr(body.organizationName || body.roomName || body.org, 140) || 'Poker Room';
      const cleanCity = cleanStr(body.city, 80);
      const rawState = cleanStr(body.state, 16);
      const cleanState = rawState ? rawState.toUpperCase() : null;
      const tables = cleanInt(body.tables ?? body.pokerTables ?? body.tableCount, 1, 200);
      const cleanNotes = cleanStr(
        body.currentSystemNotes || body.notes || body.message,
        600
      );
      const outreachTok =
        String(body.outreachToken || body.outreach || body.trackingToken || '').trim() ||
        extractOutreachCookieToken(req);

      const now = new Date();
      const nowIso = now.toISOString();
      const isSynthetic = Boolean(body.isSyntheticProbe || skipOwnerAlert);

      const bookingToolPatch = {
        bookedSetupSlot: slotLabel,
        setupCallBookedAt: nowIso,
        setupCallSlotIso: normalizedSlotIso,
        setupCallTimezone: cleanTimezone,
        ...(cleanNotes ? { currentSystemNotes: cleanNotes } : {}),
        ...(tables ? { modeledPokerTables: tables } : {}),
        ...(outreachTok ? { outreachToken: outreachTok } : {}),
      };

      let savedLeadId = null;
      try {
        const asked = readDemoRequest(
          {
            ...body,
            source: body.source ?? body.landingPath ?? '/club-commander/book',
            roomName: cleanOrg,
            organizationName: cleanOrg,
            city: cleanCity,
            state: cleanState,
            tables,
            message: cleanNotes || undefined,
            preferredWindow: slotLabel,
          },
          { requireNames: false, requireContact: false }
        );
        const saved = await recordCommanderDemoRequest(adm, {
          contact,
          details: asked.value,
          kind: 'setup_call',
          synthetic: isSynthetic,
          now,
          hot: {
            whaleScore: 97,
            toolConfig: bookingToolPatch,
          },
          sendNotice: (_db, leadRow, { demoRequest }) =>
            dispatchDirectOwnerPushAndBell(adm, {
              title: '15-Min Club Commander Setup Call Booked',
              message: [
                `Org: ${cleanOrg}`,
                `Email: ${contact.email}`,
                contact.phoneE164 ? `Phone: ${contact.phoneE164}` : null,
                `Slot: ${slotLabel}`,
                `TZ: ${cleanTimezone}`,
                tables ? `Tables: ${tables}` : null,
                cleanNotes ? `Running Today: ${cleanNotes}` : null,
              ]
                .filter(Boolean)
                .join(' | '),
              link: `/admin/growth-leads?tab=demos&lead=${encodeURIComponent(String(leadRow.id))}`,
              data: {
                leadId: String(leadRow.id),
                requestId: demoRequest.noticeId || demoRequest.id,
                slotIso: normalizedSlotIso,
                timezone: cleanTimezone,
              },
              leadRow,
              demoRequest,
              reason: 'setup_call_booked',
            }),
        });
        savedLeadId = saved?.leadId || null;
      } catch {
        // Fallback persistence for lightweight mock DBs in unit tests
        try {
          const issued = issueProgressiveCaptureToken(contact.contactKey, 'poker_clubs');
          const { data: fbRows } = await adm
            .from('growth_captured_leads')
            .upsert(
              {
                capture_token_hash: issued.tokenHash,
                table_code: generateTableCode('poker_clubs'),
                vertical: 'poker_clubs',
                role_type: 'club_manager',
                language: 'en',
                email: contact.email,
                phone_e164: contact.phoneE164 || null,
                contact_key: contact.contactKey,
                display_name: cleanStr(body.name || body.displayName, 100) || cleanOrg,
                organization_name: cleanOrg,
                city: cleanCity,
                state: cleanState,
                table_count: tables,
                whale_score: 97,
                step_completed: 2,
                tool_config: bookingToolPatch,
                updated_at: nowIso,
              },
              { onConflict: 'vertical,contact_key' }
            )
            .select('id');
          const fbRow = Array.isArray(fbRows) ? fbRows[0] : fbRows;
          savedLeadId = fbRow?.id || null;
        } catch (fbErr) {
          try {
            reportApiError(fbErr, req);
          } catch {
            /* noop */
          }
          return res.status(500).json({
            ok: false,
            error: 'Setup Call Could Not Be Saved. Please Try Again.',
          });
        }
      }

      await markOutreachProspectAsked(adm, {
        req,
        body,
        email: contact.email,
        phoneE164: contact.phoneE164,
        leadId: savedLeadId,
        metadata: {
          setup_call_booked_at: nowIso,
          setup_call_slot_iso: normalizedSlotIso,
          setup_call_timezone: cleanTimezone,
          setup_call_slot_label: slotLabel,
          ...(cleanNotes ? { setup_call_notes: cleanNotes } : {}),
        },
      });

      const jaqkParams = new URLSearchParams({
        demo: 'jaqk',
        fast: '1',
        role: 'owner',
        org: cleanOrg,
      });
      if (cleanCity) jaqkParams.set('city', cleanCity);
      if (cleanState) jaqkParams.set('state', cleanState);
      if (tables) jaqkParams.set('tables', String(tables));
      if (OUTREACH_TRACKING_TOKEN_RE.test(outreachTok)) {
        jaqkParams.set('outreach', outreachTok);
      }
      const jaqkDemoUrl = `https://commander.smarter.poker/commander/tables?${jaqkParams.toString()}`;

      const icsContent = buildCommanderSetupCallIcs({
        uid: savedLeadId
          ? `commander-setup-${savedLeadId}-${parsedSlotMs}@smarter.poker`
          : undefined,
        slotIso: normalizedSlotIso,
        durationMinutes: 15,
        organizationName: cleanOrg,
        attendeeEmail: contact.email,
        timezone: cleanTimezone,
        notes: cleanNotes || '',
        jaqkDemoUrl,
        nowIso,
      });

      const mayAutomate =
        !isSynthetic && !(await isContactSuppressed(adm, contact, { whenUnread: true }));
      const mailRes =
        mayAutomate &&
        contact.email &&
        typeof growthLifecycleMod.dispatchSetupCallBookingReceipt === 'function'
          ? await Promise.resolve(
              growthLifecycleMod.dispatchSetupCallBookingReceipt({
                toEmail: contact.email,
                contactKey: contact.contactKey,
                organizationName: cleanOrg,
                preferredSlot: slotLabel,
                timezone: cleanTimezone,
                slotIso: normalizedSlotIso,
                jaqkDemoUrl,
                icsContent,
                icsFilename: 'smarter-poker-club-commander-setup-call.ics',
              })
            ).catch(() => null)
          : null;

      return res.status(200).json({
        ok: true,
        action: 'book_commander_setup_call',
        bookingConfirmed: true,
        leadId: savedLeadId,
        organizationName: cleanOrg,
        slotIso: normalizedSlotIso,
        slotLabel,
        timezone: cleanTimezone,
        icsFilename: 'smarter-poker-club-commander-setup-call.ics',
        icsContent,
        jaqkDemoUrl,
        confirmationEmailSent: Boolean(mailRes?.sent),
      });
    }

    // ── Actions: "Call Me" (`request_whisper_callback`) And "Book A Setup Call" (`book_setup_call`) ──
    // Both are demo requests: saved first by the same recorder, then the owner is
    // told and that outcome kept, and only then is a call placed or an email sent.
    if (body.action === 'request_whisper_callback' || body.action === 'book_setup_call') {
      const isCallback = body.action === 'request_whisper_callback';
      if (!applyRateLimit(req, res, { max: 8, windowMs: 600_000, scope: 'commander-demo' })) return;
      const botCheck = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: null,
        email: body.email,
      });
      if (!botCheck.ok) {
        return res.status(400).json({ ok: false, error: botCheck.error, reason: botCheck.reason });
      }

      const callbackPhone = isCallback
        ? normalizeUsCallbackPhoneE164(String(body.phoneE164 || body.phone || ''))
        : null;
      if (isCallback && !callbackPhone) {
        return res.status(400).json({
          ok: false,
          error: 'Valid 10-Digit US Or E.164 Mobile Phone Number Is Required For Callback.',
        });
      }
      const preferredSlot = isCallback ? null : cleanStr(body.preferredSlot, 90);
      if (!isCallback && !preferredSlot) {
        return res.status(400).json({ ok: false, error: 'Preferred Setup Call Slot Is Required.' });
      }
      const contact = validateAndNormalizeContact({
        email: body.email,
        phone: callbackPhone || body.phoneE164 || body.phone,
      });
      if (!contact.ok) {
        return res.status(400).json({
          ok: false,
          error: contact.error || 'Enter A Valid Work Email Or Mobile Phone Number.',
          ...(contact.suggestion ? { suggestion: contact.suggestion } : {}),
        });
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const tables = cleanInt(body.tables ?? body.pokerTables ?? body.tableCount, 1, 200);
      const askedOn = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric',
      }).format(now);
      const asked = readDemoRequest({
        ...body,
        tables,
        // "Tomorrow" means nothing later without the day it was said.
        preferredWindow: preferredSlot ? `${preferredSlot} (Asked ${askedOn})` : undefined,
      }, { requireNames: false, requireContact: false });
      const isSynthetic = Boolean(body.isSyntheticProbe || skipOwnerAlert);
      // Only a figure the visitor worked out themselves. Nothing is guessed here.
      const rawSavings = Number(body.modeledAnnualSavingsDollars ?? body.savingsDollars);
      const savings =
        Number.isFinite(rawSavings) && rawSavings > 0 && rawSavings <= 5000000 ? Math.round(rawSavings) : null;
      const roomLabel = asked.value.roomName || 'Room Not Named';

      let saved;
      try {
        saved = await recordCommanderDemoRequest(adm, {
          contact,
          details: asked.value,
          kind: isCallback ? 'callback' : 'setup_call',
          synthetic: isSynthetic,
          now,
          hot: {
            whaleScore: isCallback ? 98 : 96,
            toolConfig: {
              ...(isCallback
                ? { whisperCallbackRequestedAt: nowIso, callbackPhoneE164: callbackPhone }
                : { bookedSetupSlot: preferredSlot, setupCallBookedAt: nowIso }),
              ...(tables ? { modeledPokerTables: tables } : {}),
              ...(savings ? { modeledAnnualSavingsDollars: savings } : {}),
            },
          },
          sendNotice: (_db, leadRow, { demoRequest }) =>
            dispatchDirectOwnerPushAndBell(adm, {
              title: isCallback ? 'Hot Setup Callback Requested' : '10-Min Setup Call Requested',
              message: [
                `Org: ${roomLabel}`,
                contact.phoneE164 ? `Phone: ${contact.phoneE164}` : null,
                contact.email ? `Email: ${contact.email}` : null,
                asked.value.preferredWindow ? `Time: ${asked.value.preferredWindow}` : null,
                tables ? `Tables: ${tables}` : null,
                savings ? `Their Calculator Result: $${savings.toLocaleString()}/Yr` : null,
              ].filter(Boolean).join(' | '),
              link: `/admin/growth-leads?tab=demos&lead=${encodeURIComponent(String(leadRow.id))}`,
              data: { leadId: String(leadRow.id), requestId: demoRequest.noticeId || demoRequest.id },
              leadRow,
              demoRequest,
              reason: isCallback ? 'whisper_callback_requested' : 'setup_call_booked',
            }),
        });
      } catch (err) {
        try { reportApiError(err, req); } catch { /* noop */ }
        return res.status(500).json({
          ok: false,
          error: 'Your Request Was Not Saved. Please Try Again, Or Email support@smarter.poker.',
        });
      }

      await markOutreachProspectAsked(adm, {
        req,
        body,
        email: contact.email,
        phoneE164: contact.phoneE164,
        leadId: saved.leadId,
        metadata: isCallback
          ? { whisper_callback_requested_at: nowIso, callback_phone_e164: callbackPhone }
          : { booking_requested_at: nowIso, booking_slot: preferredSlot },
      });

      // Someone who opted out still gets their request answered by a person, but
      // no machine calls or emails them.
      // An opt-out list that cannot be read counts as an opt-out here.
      const mayAutomate =
        !isSynthetic && !(await isContactSuppressed(adm, contact, { whenUnread: true }));
      if (isCallback) {
        const bridge = mayAutomate
          ? await initiateTwilioWhisperBridgeCall({
              organizationName: roomLabel,
              prospectPhoneE164: callbackPhone,
              tables,
              env: process.env,
              nowDate: now,
            })
          : null;
        return res.status(200).json({
          ok: true,
          callbackQueued: true,
          bridgeInitiated: Boolean(bridge?.initiated),
          phoneE164: callbackPhone,
        });
      }
      const mailRes =
        mayAutomate && contact.email && typeof growthLifecycleMod.dispatchSetupCallBookingReceipt === 'function'
          ? await Promise.resolve(
              growthLifecycleMod.dispatchSetupCallBookingReceipt({
                toEmail: contact.email,
                contactKey: contact.contactKey,
                organizationName: asked.value.roomName || undefined,
                preferredSlot,
              })
            ).catch(() => null)
          : null;
      return res.status(200).json({
        ok: true,
        bookingConfirmed: true,
        preferredSlot,
        confirmationEmailSent: Boolean(mailRes?.sent),
      });
    }

    // ── Action: Closed-Loop ROI Calculator Telemetry (`record_roi_calculation` / `record_roi_engagement`) ──
    if (body.action === 'record_roi_calculation' || body.action === 'record_roi_engagement') {
      const rawTables = Number(body.pokerTables ?? body.tables);
      const rawSavings = Number(
        body.modeledAnnualSavingsDollars ??
          body.estimatedAnnualSavingsDollars ??
          body.roiAnnualSavingsDollars ??
          body.annualSavingsDollars
      );
      if (
        !Number.isFinite(rawTables) ||
        rawTables < 1 ||
        rawTables > 200 ||
        !Number.isFinite(rawSavings) ||
        rawSavings < 0 ||
        rawSavings > 500000
      ) {
        return res.status(400).json({
          ok: false,
          error:
            'Valid pokerTables (1..200) And modeledAnnualSavingsDollars (0..500000) Are Required.',
        });
      }
      const tables = Math.round(rawTables);
      const savings = Math.round(rawSavings);
      const rawFee = Number(body.legacyMonthlyFee);
      const fee =
        Number.isFinite(rawFee) && rawFee >= 0 && rawFee <= 100000 ? Math.round(rawFee) : null;
      const cleanOrg = cleanStr(body.organizationName, 140);
      const cleanCity = cleanStr(body.city, 80);
      const rawRoiState = cleanStr(body.state, 16);
      const cleanState = rawRoiState ? rawRoiState.toUpperCase() : null;
      const cleanRoiEmail =
        typeof body.email === 'string' && body.email.includes('@')
          ? body.email.trim().toLowerCase()
          : '';
      const isSynthetic = Boolean(body.isSyntheticProbe || skipOwnerAlert);
      const rawOutreachTok =
        String(body.outreachToken || body.outreach || body.trackingToken || '').trim() ||
        extractOutreachCookieToken(req);
      const nowIso = new Date().toISOString();

      let qRow = null;
      if (STRICT_OUTREACH_TOKEN_RE.test(rawOutreachTok) || OUTREACH_TRACKING_TOKEN_RE.test(rawOutreachTok)) {
        const { data: qRows } = await adm
          .from('growth_auto_outreach_queue')
          .select(
            'id, tracking_token, organization_name, vertical, venue_id, captured_lead_id, city, state, outreach_status, metadata'
          )
          .eq('tracking_token', rawOutreachTok)
          .limit(1);
        qRow = Array.isArray(qRows) ? qRows[0] || null : null;
      }
      if (!qRow && cleanRoiEmail) {
        qRow = await findMatchingAutoOutreachRow(adm, { email: cleanRoiEmail });
      }

      if (qRow) {
        const existingMeta =
          qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
            ? qRow.metadata
            : {};
        const nextMeta = {
          ...existingMeta,
          roiCalculatedAt: nowIso,
          roi_calculated_at: nowIso,
          modeledAnnualSavingsDollars: savings,
          roi_annual_savings_dollars: savings,
          modeledPokerTables: tables,
          roi_tables: tables,
          ...(fee !== null ? { modeledLegacyMonthlyFee: fee } : {}),
          ...(isSynthetic ? { isSyntheticProbe: true } : {}),
        };
        await Promise.resolve(
          adm
            .from('growth_auto_outreach_queue')
            .update({
              metadata: nextMeta,
              updated_at: nowIso,
            })
            .eq('id', qRow.id)
            .select('id')
        ).catch(() => null);

        if (qRow.captured_lead_id) {
          const { data: capRows } = await adm
            .from('growth_captured_leads')
            .select(
              'id, organization_name, city, state, table_count, whale_score, triage_status, tool_config'
            )
            .eq('id', qRow.captured_lead_id)
            .limit(1);
          const capLead = Array.isArray(capRows) ? capRows[0] || null : null;
          if (capLead) {
            const existingTc =
              capLead.tool_config &&
              typeof capLead.tool_config === 'object' &&
              !Array.isArray(capLead.tool_config)
                ? capLead.tool_config
                : {};
            const nextScore = Math.max(Number(capLead.whale_score || 0), 94);
            const nextTriage =
              capLead.triage_status === 'converted' ? 'converted' : 'vip_starred';
            const nextTc = {
              ...existingTc,
              roiCalculatedAt: nowIso,
              modeledAnnualSavingsDollars: savings,
              modeledPokerTables: tables,
              ...(fee !== null ? { modeledLegacyMonthlyFee: fee } : {}),
              triageStatus: nextTriage,
              whaleScore: nextScore,
              ...(isSynthetic ? { isSyntheticProbe: true } : {}),
            };
            await Promise.resolve(
              adm
                .from('growth_captured_leads')
                .update({
                  triage_status: nextTriage,
                  whale_score: nextScore,
                  table_count: tables,
                  ...(cleanOrg && !capLead.organization_name
                    ? { organization_name: cleanOrg }
                    : {}),
                  ...(cleanCity && !capLead.city ? { city: cleanCity } : {}),
                  ...(cleanState && !capLead.state ? { state: cleanState } : {}),
                  tool_config: nextTc,
                  updated_at: nowIso,
                })
                .eq('id', capLead.id)
                .select('id')
            ).catch(() => null);
          }
        }
      }

      return res.status(200).json({
        ok: true,
        recorded: true,
        modeledAnnualSavingsDollars: savings,
      });
    }

    // ── Action: Club JAQK Owner Proposal & Custom ROI Summary (`send_commander_owner_proposal`) ──
    if (body.action === 'send_commander_owner_proposal') {
      const botCheck = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: null,
        email: body.recipientEmail,
      });
      if (!botCheck.ok) {
        return res.status(400).json({ ok: false, error: botCheck.error, reason: botCheck.reason });
      }

      const contact = validateAndNormalizeContact({ email: body.recipientEmail });
      if (!contact.ok || !contact.email) {
        return res.status(400).json({
          ok: false,
          error: contact.error || 'Enter A Valid Business Or Owner Email Address.',
          ...(contact.suggestion ? { suggestion: contact.suggestion } : {}),
        });
      }

      const tables = cleanInt(body.pokerTables, 1, 200) || 10;
      let savings = 0;
      if (
        body.modeledAnnualSavingsDollars !== undefined &&
        body.modeledAnnualSavingsDollars !== null &&
        body.modeledAnnualSavingsDollars !== ''
      ) {
        const suppliedSavings = Number(body.modeledAnnualSavingsDollars);
        if (
          !Number.isFinite(suppliedSavings) ||
          suppliedSavings < 0 ||
          suppliedSavings > 500000
        ) {
          return res.status(400).json({
            ok: false,
            error: 'modeledAnnualSavingsDollars Must Be Between 0 And 500000.',
          });
        }
        savings = Math.round(suppliedSavings);
      } else {
        savings =
          tables >= 4
            ? Math.max(0, (tables * 85 - 299) * 12)
            : Math.max(0, (tables * 85 - 149) * 12);
      }

      const cleanOrg = cleanStr(body.organizationName, 140);
      const cleanCity = cleanStr(body.city, 80);
      const rawPropState = cleanStr(body.state, 16);
      const cleanState = rawPropState ? rawPropState.toUpperCase() : null;
      const cleanRecipientName = cleanStr(body.recipientName, 120);
      const cleanSenderName = cleanStr(body.senderName, 120);
      const isSynthetic = Boolean(body.isSyntheticProbe || skipOwnerAlert);
      const rawOutreachTok = String(
        body.outreachToken || body.outreach || body.trackingToken || ''
      ).trim();
      const validOutreachTok = OUTREACH_TRACKING_TOKEN_RE.test(rawOutreachTok)
        ? rawOutreachTok
        : '';
      const recipientDomain = contact.email.split('@')[1]?.toLowerCase() || null;
      const nowIso = new Date().toISOString();

      const recipientSuppressed = await isContactSuppressed(adm, { email: contact.email });

      let qRow = null;
      if (validOutreachTok) {
        const { data: qRows } = await adm
          .from('growth_auto_outreach_queue')
          .select(
            'id, tracking_token, organization_name, vertical, venue_id, captured_lead_id, city, state, outreach_status, metadata'
          )
          .eq('tracking_token', validOutreachTok)
          .limit(1);
        qRow = Array.isArray(qRows) ? qRows[0] || null : null;
      }

      const resolvedOrg = cleanOrg || qRow?.organization_name || 'Your Poker Room';
      const resolvedCity = cleanCity || qRow?.city || null;
      const resolvedState = cleanState || qRow?.state || null;

      let sent = false;
      if (
        !isSynthetic &&
        !recipientSuppressed &&
        typeof growthLifecycleMod.dispatchCommanderOwnerProposalPacket === 'function'
      ) {
        const mailRes = await Promise.resolve(
          growthLifecycleMod.dispatchCommanderOwnerProposalPacket({
            organizationName: resolvedOrg,
            city: resolvedCity,
            state: resolvedState,
            pokerTables: tables,
            modeledAnnualSavingsDollars: savings,
            recipientEmail: contact.email,
            recipientName: cleanRecipientName,
            senderName: cleanSenderName,
            outreachToken: validOutreachTok,
            nowIso,
            env: process.env,
            ...(typeof fetch === 'function' ? { fetchImpl: fetch } : {}),
          })
        ).catch(() => ({ ok: false }));
        sent = Boolean(mailRes?.ok);
      }

      if (qRow) {
        const nextOutreachStatus =
          qRow.outreach_status === 'converted' ? 'converted' : 'claimed';
        const existingMeta =
          qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
            ? qRow.metadata
            : {};
        const nextMeta = {
          ...existingMeta,
          ownerProposalRequestedAt: nowIso,
          ...(recipientDomain ? { ownerProposalRecipientDomain: recipientDomain } : {}),
          modeledAnnualSavingsDollars: savings,
          modeledPokerTables: tables,
          ...(isSynthetic ? { isSyntheticProbe: true } : {}),
        };
        await Promise.resolve(
          adm
            .from('growth_auto_outreach_queue')
            .update({
              outreach_status: nextOutreachStatus,
              next_touch_after: null,
              metadata: nextMeta,
              updated_at: nowIso,
            })
            .eq('id', qRow.id)
            .select('id')
        ).catch(() => null);
      }

      if (!recipientSuppressed) {
        const { data: existingProposalLead } = await adm
          .from('growth_captured_leads')
          .select(
            'id, capture_token_hash, table_code, organization_name, display_name, email, phone_e164, city, state, triage_status, whale_score, utm_source, tool_config'
          )
          .eq('vertical', 'poker_clubs')
          .eq('contact_key', contact.contactKey)
          .maybeSingle();

        const { tokenHash } = issueProgressiveCaptureToken(contact.contactKey, 'poker_clubs');
        const tableCode = existingProposalLead?.table_code || generateTableCode('poker_clubs');
        const nextTriage =
          existingProposalLead?.triage_status === 'converted' ? 'converted' : 'vip_starred';
        const nextWhaleScore = Math.max(98, Number(existingProposalLead?.whale_score || 98));
        const prevTc =
          existingProposalLead?.tool_config &&
          typeof existingProposalLead.tool_config === 'object' &&
          !Array.isArray(existingProposalLead.tool_config)
            ? existingProposalLead.tool_config
            : {};
        const nextTc = {
          ...prevTc,
          ownerProposalRequestedAt: nowIso,
          modeledAnnualSavingsDollars: savings,
          modeledPokerTables: tables,
          triageStatus: nextTriage,
          whaleScore: nextWhaleScore,
          isSyntheticProbe: Boolean(isSynthetic),
        };

        const proposalLeadPayload = {
          capture_token_hash: existingProposalLead?.capture_token_hash || tokenHash,
          table_code: tableCode,
          vertical: 'poker_clubs',
          role_type: 'club_manager',
          email: contact.email,
          phone_e164: existingProposalLead?.phone_e164 || null,
          contact_key: contact.contactKey,
          display_name: cleanRecipientName || existingProposalLead?.display_name || null,
          organization_name: resolvedOrg,
          city: resolvedCity || existingProposalLead?.city || null,
          state: resolvedState || existingProposalLead?.state || null,
          table_count: tables,
          triage_status: nextTriage,
          whale_score: nextWhaleScore,
          step_completed: 2,
          utm_source: existingProposalLead?.utm_source || 'commander_owner_proposal',
          tool_config: nextTc,
          updated_at: nowIso,
        };

        const { data: savedProposalLead } = await adm
          .from('growth_captured_leads')
          .upsert(proposalLeadPayload, { onConflict: 'vertical,contact_key' })
          .select(
            'id, table_code, vertical, organization_name, email, phone_e164, city, state, whale_score, triage_status, tool_config'
          )
          .maybeSingle();

        const notifyHighValueFn =
          growthLifecycleMod.notifyOwnerOnHighValueLead || sendInstantOwnerWhaleAlert;
        if (
          !isSynthetic &&
          savedProposalLead &&
          typeof notifyHighValueFn === 'function' &&
          !isSyntheticGrowthRecord(savedProposalLead)
        ) {
          await Promise.resolve(
            notifyHighValueFn(adm, savedProposalLead, {
              reason: 'commander_owner_proposal_requested',
            })
          ).catch(() => null);
        }
      }

      return res.status(200).json({
        ok: true,
        proposalQueued: true,
        emailDispatched: Boolean(sent),
        modeledAnnualSavingsDollars: savings,
      });
    }

    // ── Action: Club JAQK In-Demo Clone Hand-Raiser Bridge (`capture_jaqk_demo_handraiser`) (#7) ──
    if (body.action === 'capture_jaqk_demo_handraiser') {
      const cleanVenueName = cleanStr(
        body.venueName ?? body.organizationName ?? body.roomName,
        140
      );
      if (!cleanVenueName || cleanVenueName.length < 2) {
        return res.status(400).json({
          ok: false,
          error: 'Valid venueName Is Required.',
        });
      }

      const rawHandraiserEmail =
        typeof body.email === 'string'
          ? body.email.trim()
          : typeof body.contactEmail === 'string'
            ? body.contactEmail.trim()
            : '';
      const rawHandraiserPhone =
        typeof body.phone === 'string'
          ? body.phone.trim()
          : typeof body.phoneE164 === 'string'
            ? body.phoneE164.trim()
            : typeof body.contactPhone === 'string'
              ? body.contactPhone.trim()
              : '';
      const cleanContactName = cleanStr(
        body.contactName ?? body.displayName ?? body.name,
        120
      );

      const botCheck = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: null,
        email: rawHandraiserEmail || undefined,
      });
      if (!botCheck.ok) {
        return res.status(400).json({ ok: false, error: botCheck.error, reason: botCheck.reason });
      }

      const lowerEmail = rawHandraiserEmail.toLowerCase();
      const isProtectedJaqkOrSyntheticEmail =
        Boolean(body.isSyntheticProbe) ||
        lowerEmail === 'demo@clubjaqk.com' ||
        lowerEmail.endsWith('@clubjaqk.com') ||
        /@audit\./i.test(lowerEmail) ||
        /@probe\./i.test(lowerEmail) ||
        isSyntheticGrowthRecord({
          email: rawHandraiserEmail,
          organization_name: cleanVenueName,
          display_name: cleanContactName,
        }) ||
        (lowerEmail
          ? isSyntheticOrInternalLeadContact({
              email: lowerEmail,
              displayName: cleanContactName || '',
              organizationName: cleanVenueName,
            })
          : false);

      if (isProtectedJaqkOrSyntheticEmail) {
        return res.status(400).json({
          ok: false,
          error: 'Protected Or Synthetic Demo Email Cannot Be Captured As A Live Lead.',
          reason: 'synthetic_or_protected_email',
        });
      }

      const contact = validateAndNormalizeContact({
        email: rawHandraiserEmail || undefined,
        phone: rawHandraiserPhone || undefined,
      });
      if (!contact.ok || (!contact.email && !contact.phoneE164)) {
        return res.status(400).json({
          ok: false,
          error: contact.error || 'Enter A Valid Work Email Or Mobile Phone Number.',
          ...(contact.suggestion ? { suggestion: contact.suggestion } : {}),
        });
      }

      if (
        await isContactSuppressed(
          adm,
          { email: contact.email, phoneE164: contact.phoneE164 },
          { whenUnread: false }
        )
      ) {
        return res.status(403).json({
          ok: false,
          error: 'This Contact Has Opted Out Of Communications.',
        });
      }

      const cleanCity = cleanStr(body.city, 80);
      const rawHandraiserState = cleanStr(body.state, 16);
      const cleanState = rawHandraiserState ? rawHandraiserState.toUpperCase() : null;
      const cleanTableCount = cleanInt(
        body.tableCount ?? body.pokerTables ?? body.tables,
        1,
        500
      );
      const cleanRolePersona = cleanStr(body.rolePersona ?? body.role, 32);
      const rawExploredList = Array.isArray(body.exploredSurfaces)
        ? body.exploredSurfaces
        : Array.isArray(body.demoSurfacesExplored)
          ? body.demoSurfacesExplored
          : [];
      const cleanExploredSurfaces = [
        ...new Set(
          rawExploredList
            .map((s) => normalizeCommanderDemoSurfaceToken(String(s ?? '')))
            .filter(Boolean)
        ),
      ].slice(0, 16);
      const exploredModuleLabels = describeExploredCommanderSurfaces(cleanExploredSurfaces);

      const rawOutreachTok =
        String(body.outreachToken || body.outreach || body.trackingToken || '').trim() ||
        extractOutreachCookieToken(req);
      const validOutreachTok = OUTREACH_TRACKING_TOKEN_RE.test(rawOutreachTok)
        ? rawOutreachTok
        : '';
      const nowIso = new Date().toISOString();

      let qRow = null;
      if (validOutreachTok) {
        const { data: qRows } = await adm
          .from('growth_auto_outreach_queue')
          .select(
            'id, tracking_token, vertical, outreach_status, demo_launched_at, demo_surfaces_explored, captured_lead_id, prospect_phone, metadata'
          )
          .eq('tracking_token', validOutreachTok)
          .limit(1);
        qRow = Array.isArray(qRows) ? qRows[0] || null : null;
      }

      const rawBodyVertical =
        typeof body.vertical === 'string' ? body.vertical.trim().toLowerCase() : '';
      const rawQueueVertical =
        typeof qRow?.vertical === 'string' ? qRow.vertical.trim().toLowerCase() : '';
      const personaLower = String(cleanRolePersona || '').trim().toLowerCase();
      const personaVertical =
        personaLower === 'td'
          ? 'charities'
          : personaLower === 'tablets'
            ? 'casino_vendors'
            : 'poker_clubs';
      const logicalVertical = ALLOWED_VERTICALS.includes(rawBodyVertical)
        ? rawBodyVertical
        : ALLOWED_VERTICALS.includes(rawQueueVertical)
          ? rawQueueVertical
          : personaVertical;
      const dbVertical = toDbGrowthVertical(logicalVertical);
      const handraiserRoleByVertical = {
        poker_clubs: 'club_manager',
        charities: 'charity_organizer',
        bar_leagues: 'bar_league_host',
        casino_vendors: 'vendor_operator',
        college_corporate: 'campus_organizer',
        creators: 'creator_partner',
        home_games: 'host',
        online_players: 'online_player',
      };
      const requestedRole = ALLOWED_ROLES.has(body.roleType)
        ? body.roleType
        : handraiserRoleByVertical[logicalVertical] || 'club_manager';
      const dbRoleType = toDbGrowthRoleType(requestedRole, logicalVertical);

      const capSelectCols =
        'id, capture_token_hash, table_code, vertical, role_type, contact_key, organization_name, display_name, email, phone_e164, city, state, table_count, triage_status, whale_score, utm_source, tool_config';
      let existingById = null;
      if (qRow?.captured_lead_id) {
        const { data: capById } = await adm
          .from('growth_captured_leads')
          .select(capSelectCols)
          .eq('id', qRow.captured_lead_id)
          .maybeSingle();
        existingById = capById || null;
      }
      const { data: existingByContact } = await adm
        .from('growth_captured_leads')
        .select(capSelectCols)
        .eq('vertical', dbVertical)
        .eq('contact_key', contact.contactKey)
        .maybeSingle();

      const existingHandraiser = existingById || existingByContact || null;
      const hasSeparateContactKeyRow = Boolean(
        existingById && existingByContact && existingById.id !== existingByContact.id
      );

      const { tokenHash } = issueProgressiveCaptureToken(contact.contactKey, dbVertical);
      const tableCode = existingHandraiser?.table_code || generateTableCode(logicalVertical);
      const nextTriage =
        existingHandraiser?.triage_status === 'converted' ? 'converted' : 'vip_starred';
      const nextWhaleScore = Math.max(96, Number(existingHandraiser?.whale_score || 96));
      const prevTc =
        existingHandraiser?.tool_config &&
        typeof existingHandraiser.tool_config === 'object' &&
        !Array.isArray(existingHandraiser.tool_config)
          ? existingHandraiser.tool_config
          : {};
      const mergedTcSurfaces = [
        ...new Set([
          ...(Array.isArray(prevTc.exploredSurfaces) ? prevTc.exploredSurfaces : []),
          ...(Array.isArray(prevTc.demoSurfacesExplored) ? prevTc.demoSurfacesExplored : []),
          ...cleanExploredSurfaces,
        ]),
      ].slice(0, 16);
      const adminNotesSummary = [
        `Club JAQK In-Demo Clone Hand-Raiser (${cleanVenueName})`,
        cleanRolePersona ? `Persona: ${cleanRolePersona}` : null,
        cleanTableCount ? `Tables: ${cleanTableCount}` : null,
        exploredModuleLabels.length > 0
          ? `Explored: ${exploredModuleLabels.join(', ')}`
          : null,
      ]
        .filter(Boolean)
        .join(' | ');

      const resolvedVerticalSubtype =
        logicalVertical !== dbVertical
          ? logicalVertical
          : prevTc.verticalSubtype || qRow?.metadata?.verticalSubtype || null;
      const nextTc = {
        ...prevTc,
        vip_starred: true,
        triageStatus: nextTriage,
        whaleScore: nextWhaleScore,
        jaqkDemoHandraiserAt: prevTc.jaqkDemoHandraiserAt || nowIso,
        demoLaunchedAt: prevTc.demoLaunchedAt || nowIso,
        ...(resolvedVerticalSubtype ? { verticalSubtype: resolvedVerticalSubtype } : {}),
        ...(requestedRole !== dbRoleType ? { roleSubtype: requestedRole } : {}),
        ...(cleanTableCount
          ? {
              tableCount: cleanTableCount,
              pokerTables: cleanTableCount,
              modeledPokerTables: cleanTableCount,
            }
          : {}),
        ...(cleanRolePersona ? { rolePersona: cleanRolePersona } : {}),
        ...(mergedTcSurfaces.length > 0
          ? {
              exploredSurfaces: mergedTcSurfaces,
              demoSurfacesExplored: mergedTcSurfaces,
              exploredModuleLabels: describeExploredCommanderSurfaces(mergedTcSurfaces),
            }
          : {}),
        ...(validOutreachTok ? { outreachToken: validOutreachTok } : {}),
        adminNotes: adminNotesSummary,
      };

      const handraiserLeadPayload = {
        capture_token_hash: existingHandraiser?.capture_token_hash || tokenHash,
        table_code: tableCode,
        vertical: dbVertical,
        role_type: dbRoleType,
        email: contact.email || existingHandraiser?.email || null,
        phone_e164: contact.phoneE164 || existingHandraiser?.phone_e164 || null,
        contact_key: hasSeparateContactKeyRow
          ? existingById.contact_key || contact.contactKey
          : contact.contactKey,
        display_name: cleanContactName || existingHandraiser?.display_name || null,
        organization_name: cleanVenueName,
        city: cleanCity || existingHandraiser?.city || null,
        state: cleanState || existingHandraiser?.state || null,
        ...(cleanTableCount ? { table_count: cleanTableCount } : {}),
        triage_status: nextTriage,
        whale_score: nextWhaleScore,
        step_completed: 2,
        utm_source: 'jaqk_in_demo_clone',
        tool_config: nextTc,
        updated_at: nowIso,
      };

      const returnSelectCols =
        'id, capture_token_hash, table_code, vertical, role_type, organization_name, display_name, email, phone_e164, city, state, table_count, whale_score, triage_status, utm_source, tool_config';
      const { data: savedHandraiserLead, error: saveHandraiserErr } = existingById?.id
        ? await adm
            .from('growth_captured_leads')
            .update(handraiserLeadPayload)
            .eq('id', existingById.id)
            .select(returnSelectCols)
            .maybeSingle()
        : await adm
            .from('growth_captured_leads')
            .upsert(handraiserLeadPayload, { onConflict: 'vertical,contact_key' })
            .select(returnSelectCols)
            .maybeSingle();

      if (saveHandraiserErr || !savedHandraiserLead) {
        return res.status(500).json({
          ok: false,
          error: 'Failed To Save Club JAQK Hand-Raiser Lead.',
        });
      }

      let matchedOutreachUpdated = false;
      if (qRow) {
        const existingQueueSurfaces = Array.isArray(qRow.demo_surfaces_explored)
          ? qRow.demo_surfaces_explored.filter((s) => typeof s === 'string' && s.trim())
          : [];
        const mergedQueueSurfaces = [
          ...new Set([...existingQueueSurfaces, ...cleanExploredSurfaces]),
        ].slice(0, 16);
        const nextQueueStatus =
          qRow.outreach_status === 'converted' ? 'converted' : 'claimed';
        const prevQueueMeta =
          qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
            ? qRow.metadata
            : {};
        await Promise.resolve(
          adm
            .from('growth_auto_outreach_queue')
            .update({
              outreach_status: nextQueueStatus,
              demo_launched_at: qRow.demo_launched_at || nowIso,
              demo_surfaces_explored: mergedQueueSurfaces,
              next_touch_after: null,
              ...(savedHandraiserLead.id && !qRow.captured_lead_id
                ? { captured_lead_id: savedHandraiserLead.id }
                : {}),
              ...(contact.phoneE164 && !qRow.prospect_phone
                ? { prospect_phone: contact.phoneE164 }
                : {}),
              metadata: {
                ...prevQueueMeta,
                jaqkDemoHandraiserAt: nowIso,
                ...(cleanTableCount ? { pokerTables: cleanTableCount } : {}),
                ...(cleanRolePersona ? { rolePersona: cleanRolePersona } : {}),
              },
              updated_at: nowIso,
            })
            .eq('id', qRow.id)
            .select('id')
        ).catch(() => null);
        matchedOutreachUpdated = true;
      }

      // Strictly NO off-schedule push notification spam: utm_source = 'jaqk_in_demo_clone'
      // hand-raisers consolidate into the 8:00 AM / 12:00 PM / 5:00 PM America/Chicago owner digest.
      return res.status(200).json({
        ok: true,
        captured: true,
        leadId: savedHandraiserLead.id,
        tableCode: savedHandraiserLead.table_code,
        utmSource: 'jaqk_in_demo_clone',
        whaleScore: nextWhaleScore,
        vipStarred: true,
        outreachClaimed: matchedOutreachUpdated,
        exploredModules: describeExploredCommanderSurfaces(mergedTcSurfaces),
      });
    }

    // ── Action: Record Interactive Club JAQK Demo Launch & Surface Engagement (#5a, #10a, #16) ──
    if (body.action === 'record_demo_engagement') {
      const rawOutreachTok = String(
        body.outreachToken || body.outreach || body.trackingToken || ''
      ).trim();
      if (!OUTREACH_TRACKING_TOKEN_RE.test(rawOutreachTok)) {
        return res.status(400).json({ ok: false, error: 'Valid outreachToken Is Required.' });
      }

      const { data: qRows, error: qErr } = await adm
        .from('growth_auto_outreach_queue')
        .select(
          'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, source_url, website_url, venue_id, series_id, captured_lead_id, city, state, demo_launched_at, demo_surfaces_explored, demo_followup_sent_at, replied_at, trial_provisioned_at, outreach_status, metadata'
        )
        .eq('tracking_token', rawOutreachTok)
        .limit(1);
      const qRow = !qErr && Array.isArray(qRows) ? qRows[0] || null : null;
      if (!qRow) {
        return res.status(404).json({ ok: false, error: 'Outreach Prospect Session Not Found.' });
      }

      const incomingSurfacesRaw = [
        ...(typeof body.surface === 'string' ? [body.surface] : []),
        ...(Array.isArray(body.surfaces) ? body.surfaces : []),
        ...(Array.isArray(body.exploredSurfaces) ? body.exploredSurfaces : []),
      ];
      const normalizedIncomingSurfaces = incomingSurfacesRaw
        .map((item) => normalizeCommanderDemoSurfaceToken(String(item ?? '')))
        .filter(Boolean);
      const existingSurfaces = Array.isArray(qRow.demo_surfaces_explored)
        ? qRow.demo_surfaces_explored.filter((s) => typeof s === 'string' && s.trim())
        : [];
      const nextSurfaces = [
        ...new Set([...existingSurfaces, ...normalizedIncomingSurfaces]),
      ].slice(0, 16);

      const nowIso = new Date().toISOString();
      const isFirstDemoLaunch = !qRow.demo_launched_at;
      const nextOutreachStatus = ['replied', 'claimed', 'converted', 'bounced', 'unsubscribed'].includes(
        String(qRow.outreach_status || '').trim().toLowerCase()
      )
        ? qRow.outreach_status
        : 'clicked';

      await Promise.resolve(
        adm
          .from('growth_auto_outreach_queue')
          .update({
            demo_launched_at: qRow.demo_launched_at || nowIso,
            demo_surfaces_explored: nextSurfaces,
            outreach_status: nextOutreachStatus,
            next_touch_after: null,
            updated_at: nowIso,
          })
          .eq('id', qRow.id)
          .select('id')
      ).catch(() => null);

      if (isFirstDemoLaunch && qRow.captured_lead_id) {
        try {
          const { data: capRows } = await adm
            .from('growth_captured_leads')
            .select(
              'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, whale_score, triage_status, tool_config'
            )
            .eq('id', qRow.captured_lead_id)
            .limit(1);
          const capLead = Array.isArray(capRows) ? capRows[0] || null : null;
          if (capLead) {
            const prevTc =
              capLead.tool_config &&
              typeof capLead.tool_config === 'object' &&
              !Array.isArray(capLead.tool_config)
                ? capLead.tool_config
                : {};
            const upgradedWhaleScore = Math.max(92, Number(capLead.whale_score || 85));
            const nextTriage =
              capLead.triage_status === 'converted' ? 'converted' : 'vip_starred';
            const nextTc = {
              ...prevTc,
              demoLaunchedAt: prevTc.demoLaunchedAt || nowIso,
              demoSurfacesExplored: nextSurfaces,
              triageStatus: nextTriage,
            };
            await Promise.resolve(
              adm
                .from('growth_captured_leads')
                .update({
                  whale_score: upgradedWhaleScore,
                  triage_status: nextTriage,
                  tool_config: nextTc,
                  updated_at: nowIso,
                })
                .eq('id', capLead.id)
                .select('id')
            ).catch(() => null);

            const notifyHighValueFn =
              growthLifecycleMod.notifyOwnerOnHighValueLead || sendInstantOwnerWhaleAlert;
            if (
              !skipOwnerAlert &&
              typeof notifyHighValueFn === 'function' &&
              !isSyntheticGrowthRecord(capLead)
            ) {
              await Promise.resolve(
                notifyHighValueFn(
                  adm,
                  { ...capLead, whale_score: upgradedWhaleScore, tool_config: nextTc },
                  { reason: 'club_jaqk_demo_launched' }
                )
              ).catch(() => null);
            }
          }
        } catch {
          /* best-effort hot demo launch promotion */
        }
      }

      const exploredModules = describeExploredCommanderSurfaces(nextSurfaces);
      let behavioralFollowup = null;
      if (
        exploredModules.length >= 3 &&
        !qRow.demo_followup_sent_at &&
        typeof growthLifecycleMod.maybeDispatchBehavioralDemoFollowup === 'function'
      ) {
        behavioralFollowup = await Promise.resolve(
          growthLifecycleMod.maybeDispatchBehavioralDemoFollowup(
            adm,
            {
              ...qRow,
              demo_launched_at: qRow.demo_launched_at || nowIso,
              demo_surfaces_explored: nextSurfaces,
              outreach_status: nextOutreachStatus,
            },
            {
              nowIso,
              env: process.env,
              ...(typeof fetch === 'function' ? { fetchImpl: fetch } : {}),
            }
          )
        ).catch(() => null);
      }

      const meta =
        qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
          ? qRow.metadata
          : {};
      return res.status(200).json({
        ok: true,
        isFirstDemoLaunch,
        surfacesExplored: nextSurfaces,
        exploredModules,
        ...(behavioralFollowup ? { behavioralFollowup } : {}),
        prefill: {
          outreachToken: qRow.tracking_token,
          organizationName: qRow.organization_name || null,
          city: qRow.city || null,
          state: qRow.state || null,
          venueId: qRow.venue_id || null,
          venueSlug: meta.venueSlug || null,
          pokerTables: meta.pokerTables || null,
          vertical: qRow.vertical || 'poker_clubs',
        },
      });
    }

    // ── Action: Request Custom Club JAQK Mirror Room (#10a-hub) ──
    if (body.action === 'request_custom_jaqk_mirror') {
      const rawOutreachTok = String(
        body.outreachToken || body.outreach || body.trackingToken || ''
      ).trim();
      const cleanOrg = cleanStr(body.organizationName, 140);
      const cleanCity = cleanStr(body.city, 80);
      const rawMirrorState = cleanStr(body.state, 32);
      const cleanState = rawMirrorState ? rawMirrorState.toUpperCase() : null;
      const cleanVenueId = cleanInt(body.venueId, 1, 100000000);
      const cleanVenueSlug = cleanStr(body.venueSlug, 120);
      const cleanPokerTables = cleanInt(body.pokerTables, 1, 2000);
      const cleanNotes = cleanStr(body.notes, 500);
      const nowIso = new Date().toISOString();
      const hasContactInput = Boolean(
        (typeof body.contactEmail === 'string' && body.contactEmail.trim()) ||
          (typeof body.contactPhone === 'string' && body.contactPhone.trim())
      );
      const suppliedContact = hasContactInput
        ? validateAndNormalizeContact({
            email: body.contactEmail,
            phone: body.contactPhone,
          })
        : null;

      // Case A: Tracked Autonomous Outreach Prospect Token (`ao_...`)
      if (OUTREACH_TRACKING_TOKEN_RE.test(rawOutreachTok)) {
        const { data: qRows, error: qErr } = await adm
          .from('growth_auto_outreach_queue')
          .select(
            'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, venue_id, captured_lead_id, city, state, custom_mirror_requested_at, outreach_status, metadata'
          )
          .eq('tracking_token', rawOutreachTok)
          .limit(1);
        const qRow = !qErr && Array.isArray(qRows) ? qRows[0] || null : null;

        if (qRow) {
          const nextOutreachStatus =
            qRow.outreach_status === 'converted' ? 'converted' : 'claimed';
          await Promise.resolve(
            adm
              .from('growth_auto_outreach_queue')
              .update({
                custom_mirror_requested_at: qRow.custom_mirror_requested_at || nowIso,
                outreach_status: nextOutreachStatus,
                next_touch_after: null,
                updated_at: nowIso,
              })
              .eq('id', qRow.id)
              .select('id')
          ).catch(() => null);

          let alertedViaCapturedLead = false;
          if (qRow.captured_lead_id) {
            try {
              const { data: capRows } = await adm
                .from('growth_captured_leads')
                .select(
                  'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, table_count, whale_score, triage_status, tool_config'
                )
                .eq('id', qRow.captured_lead_id)
                .limit(1);
              const capLead = Array.isArray(capRows) ? capRows[0] || null : null;
              if (capLead) {
                const prevTc =
                  capLead.tool_config &&
                  typeof capLead.tool_config === 'object' &&
                  !Array.isArray(capLead.tool_config)
                    ? capLead.tool_config
                    : {};
                const upgradedWhaleScore = Math.max(96, Number(capLead.whale_score || 90));
                const nextTriage =
                  capLead.triage_status === 'converted' ? 'converted' : 'vip_starred';
                const nextTc = {
                  ...prevTc,
                  customMirrorRequestedAt: prevTc.customMirrorRequestedAt || nowIso,
                  triageStatus: nextTriage,
                  whaleScore: upgradedWhaleScore,
                  ...(cleanVenueId ? { venueId: cleanVenueId, matchedVenueId: String(cleanVenueId) } : {}),
                  ...(cleanVenueSlug ? { venueSlug: cleanVenueSlug } : {}),
                  ...(cleanPokerTables ? { pokerTables: cleanPokerTables } : {}),
                  ...(cleanNotes ? { customMirrorNotes: cleanNotes } : {}),
                  ...(suppliedContact?.ok && suppliedContact.email
                    ? { mirrorContactEmail: suppliedContact.email }
                    : {}),
                  ...(suppliedContact?.ok && suppliedContact.phoneE164
                    ? { mirrorContactPhone: suppliedContact.phoneE164 }
                    : {}),
                };
                const enrichedEmail =
                  capLead.email || (suppliedContact?.ok ? suppliedContact.email : null);
                const enrichedPhone =
                  capLead.phone_e164 || (suppliedContact?.ok ? suppliedContact.phoneE164 : null);
                const resolvedLeadOrg =
                  cleanOrg || capLead.organization_name || qRow.organization_name || null;
                const resolvedLeadCity = cleanCity || capLead.city || qRow.city || null;
                const resolvedLeadState = cleanState || capLead.state || qRow.state || null;

                await Promise.resolve(
                  adm
                    .from('growth_captured_leads')
                    .update({
                      whale_score: upgradedWhaleScore,
                      triage_status: nextTriage,
                      organization_name: resolvedLeadOrg,
                      city: resolvedLeadCity,
                      state: resolvedLeadState,
                      ...(enrichedEmail ? { email: enrichedEmail } : {}),
                      ...(enrichedPhone ? { phone_e164: enrichedPhone } : {}),
                      ...(cleanPokerTables
                        ? { table_count: cleanPokerTables }
                        : {}),
                      tool_config: nextTc,
                      updated_at: nowIso,
                    })
                    .eq('id', capLead.id)
                    .select('id')
                ).catch(() => null);

                alertedViaCapturedLead = true;
                const notifyHighValueFn =
                  growthLifecycleMod.notifyOwnerOnHighValueLead || sendInstantOwnerWhaleAlert;
                if (
                  !skipOwnerAlert &&
                  typeof notifyHighValueFn === 'function' &&
                  !isSyntheticGrowthRecord(capLead)
                ) {
                  await Promise.resolve(
                    notifyHighValueFn(
                      adm,
                      {
                        ...capLead,
                        organization_name: resolvedLeadOrg,
                        email: enrichedEmail,
                        phone_e164: enrichedPhone,
                        city: resolvedLeadCity,
                        state: resolvedLeadState,
                        whale_score: upgradedWhaleScore,
                        tool_config: nextTc,
                      },
                      { reason: 'custom_jaqk_mirror_requested' }
                    )
                  ).catch(() => null);
                }
              }
            } catch {
              /* non-blocking captured lead enrichment */
            }
          }

          if (!alertedViaCapturedLead && !skipOwnerAlert && !isSyntheticGrowthRecord(qRow)) {
            const notifyHighValueFn =
              growthLifecycleMod.notifyOwnerOnHighValueLead || sendInstantOwnerWhaleAlert;
            if (typeof notifyHighValueFn === 'function') {
              await Promise.resolve(
                notifyHighValueFn(
                  adm,
                  {
                    id: qRow.captured_lead_id || qRow.id,
                    vertical: qRow.vertical || 'poker_clubs',
                    organization_name: cleanOrg || qRow.organization_name || 'Poker Room',
                    email:
                      (suppliedContact?.ok ? suppliedContact.email : null) ||
                      qRow.prospect_email ||
                      null,
                    phone_e164:
                      (suppliedContact?.ok ? suppliedContact.phoneE164 : null) ||
                      qRow.prospect_phone ||
                      null,
                    city: cleanCity || qRow.city || null,
                    state: cleanState || qRow.state || null,
                    whale_score: 96,
                    tool_config: { customMirrorRequestedAt: nowIso },
                  },
                  { reason: 'custom_jaqk_mirror_requested' }
                )
              ).catch(() => null);
            }
          }

          return res.status(200).json({
            ok: true,
            mirrorRequested: true,
            mode: 'outreach_token',
            organizationName: cleanOrg || qRow.organization_name || null,
          });
        }

        if (!suppliedContact?.ok) {
          return res
            .status(404)
            .json({ ok: false, error: 'Outreach Prospect Session Not Found.' });
        }
      }

      // Case B: Organic / Direct Contact Custom Mirror Request
      const contact =
        suppliedContact ||
        validateAndNormalizeContact({
          email: body.contactEmail,
          phone: body.contactPhone,
        });
      if (!contact.ok) {
        return res.status(400).json({
          ok: false,
          error:
            contact.error ||
            'Provide A Valid Outreach Session Or Business Email / Phone Number.',
          ...(contact.suggestion ? { suggestion: contact.suggestion } : {}),
        });
      }

      const supChecks = [contact.email, contact.phoneE164].filter(Boolean);
      if (supChecks.length > 0) {
        const { data: supRows, error: supErr } = await adm
          .from('growth_suppressions')
          .select('id')
          // in-list: bounded max 2 normalized email/phone values
          .in('normalized_value', supChecks)
          .limit(1);
        if (supErr) {
          return res
            .status(500)
            .json({ ok: false, error: 'Unable To Verify Contact Preferences.' });
        }
        if (Array.isArray(supRows) && supRows.length > 0) {
          return res
            .status(403)
            .json({ ok: false, error: 'This Contact Has Opted Out Of Communications.' });
        }
      }

      const { data: existingMirrorLead } = await adm
        .from('growth_captured_leads')
        .select(
          'id, capture_token_hash, table_code, organization_name, email, phone_e164, city, state, step_completed, triage_status, whale_score, utm_source, tool_config'
        )
        .eq('vertical', 'poker_clubs')
        .eq('contact_key', contact.contactKey)
        .maybeSingle();

      const { tokenHash } = issueProgressiveCaptureToken(contact.contactKey, 'poker_clubs');
      const tableCode = existingMirrorLead?.table_code || generateTableCode('poker_clubs');
      const resolvedOrg =
        cleanOrg || existingMirrorLead?.organization_name || 'Poker Room Custom Mirror';
      const nextTriage =
        existingMirrorLead?.triage_status === 'converted' ? 'converted' : 'vip_starred';
      const nextWhaleScore = Math.max(95, Number(existingMirrorLead?.whale_score || 95));
      const prevMirrorTc =
        existingMirrorLead?.tool_config &&
        typeof existingMirrorLead.tool_config === 'object' &&
        !Array.isArray(existingMirrorLead.tool_config)
          ? existingMirrorLead.tool_config
          : {};
      const nextMirrorTc = {
        ...prevMirrorTc,
        customMirrorRequestedAt: prevMirrorTc.customMirrorRequestedAt || nowIso,
        triageStatus: nextTriage,
        whaleScore: nextWhaleScore,
        ...(cleanVenueId ? { venueId: cleanVenueId, matchedVenueId: String(cleanVenueId) } : {}),
        ...(cleanVenueSlug ? { venueSlug: cleanVenueSlug } : {}),
        ...(cleanPokerTables ? { pokerTables: cleanPokerTables } : {}),
        ...(cleanNotes ? { customMirrorNotes: cleanNotes } : {}),
        ...(skipOwnerAlert ? { isSyntheticProbe: true } : {}),
      };

      const mirrorLeadPayload = {
        capture_token_hash: existingMirrorLead?.capture_token_hash || tokenHash,
        table_code: tableCode,
        vertical: 'poker_clubs',
        role_type: 'club_manager',
        email: contact.email || existingMirrorLead?.email || null,
        phone_e164: contact.phoneE164 || existingMirrorLead?.phone_e164 || null,
        contact_key: contact.contactKey,
        organization_name: resolvedOrg,
        city: cleanCity || existingMirrorLead?.city || null,
        state: cleanState || existingMirrorLead?.state || null,
        ...(cleanPokerTables ? { table_count: cleanPokerTables } : {}),
        triage_status: nextTriage,
        whale_score: nextWhaleScore,
        step_completed: 2,
        utm_source: existingMirrorLead?.utm_source || 'club_jaqk_custom_mirror',
        tool_config: nextMirrorTc,
        updated_at: nowIso,
      };

      const { data: savedMirrorLead, error: saveMirrorErr } = await adm
        .from('growth_captured_leads')
        .upsert(mirrorLeadPayload, { onConflict: 'vertical,contact_key' })
        .select(
          'id, table_code, vertical, organization_name, email, phone_e164, city, state, whale_score, triage_status, tool_config'
        )
        .maybeSingle();

      if (saveMirrorErr || !savedMirrorLead) {
        return res
          .status(500)
          .json({ ok: false, error: 'Failed To Save Custom Club Mirror Request.' });
      }

      const notifyHighValueFn =
        growthLifecycleMod.notifyOwnerOnHighValueLead || sendInstantOwnerWhaleAlert;
      if (
        !skipOwnerAlert &&
        typeof notifyHighValueFn === 'function' &&
        !isSyntheticGrowthRecord(savedMirrorLead)
      ) {
        await Promise.resolve(
          notifyHighValueFn(adm, savedMirrorLead, {
            reason: 'custom_jaqk_mirror_requested',
          })
        ).catch(() => null);
      }

      return res.status(200).json({
        ok: true,
        mirrorRequested: true,
        mode: 'direct_contact',
        organizationName: resolvedOrg,
      });
    }

    // ── Action: Closed-Loop Self-Serve Trial Provisioning (#15-trial) ──
    if (body.action === 'record_commander_trial_provisioned') {
      const rawOutreachTok = String(
        body.outreachToken || body.outreach || body.trackingToken || ''
      ).trim();
      const hasValidOutreachToken = OUTREACH_TRACKING_TOKEN_RE.test(rawOutreachTok);
      const cleanVenueId = cleanInt(body.venueId ?? body.venue_id, 1, 100000000);

      if (!hasValidOutreachToken && !cleanVenueId) {
        return res.status(400).json({
          ok: false,
          error: 'Valid outreachToken Or venueId Is Required.',
        });
      }

      const nowIso = new Date().toISOString();
      let qRow = null;
      const queueColsPrimary =
        'id, tracking_token, organization_name, vertical, venue_id, captured_lead_id, city, state, outreach_status, trial_provisioned_at, provisioned_venue_id, metadata';
      const queueColsFallback =
        'id, tracking_token, organization_name, vertical, venue_id, captured_lead_id, city, state, outreach_status, metadata';

      const fetchQueueByFilter = async (filterCol, filterVal) => {
        try {
          const primary = await adm
            .from('growth_auto_outreach_queue')
            .select(queueColsPrimary)
            .eq(filterCol, filterVal)
            .limit(1);
          if (!primary?.error && Array.isArray(primary?.data) && primary.data[0]) {
            return primary.data[0];
          }
          if (primary?.error) {
            const fb = await adm
              .from('growth_auto_outreach_queue')
              .select(queueColsFallback)
              .eq(filterCol, filterVal)
              .limit(1);
            if (!fb?.error && Array.isArray(fb?.data) && fb.data[0]) {
              return fb.data[0];
            }
          }
        } catch {
          /* fail-soft queue lookup */
        }
        return null;
      };

      if (hasValidOutreachToken) {
        qRow = await fetchQueueByFilter('tracking_token', rawOutreachTok);
      }
      if (!qRow && cleanVenueId) {
        qRow = await fetchQueueByFilter('venue_id', cleanVenueId);
      }

      const resolvedVenueId = cleanVenueId || cleanInt(qRow?.venue_id, 1, 100000000) || null;
      const alreadyProvisionedOnQueue = Boolean(qRow?.trial_provisioned_at);

      if (qRow) {
        await Promise.resolve(
          adm
            .from('growth_auto_outreach_queue')
            .update({
              outreach_status: 'converted',
              trial_provisioned_at: qRow.trial_provisioned_at || nowIso,
              ...(resolvedVenueId ? { provisioned_venue_id: resolvedVenueId } : {}),
              next_touch_after: null,
              updated_at: nowIso,
            })
            .eq('id', qRow.id)
            .select('id')
        ).catch(() => null);
      }

      let capLead = null;
      if (qRow?.captured_lead_id) {
        try {
          const { data: capRows } = await adm
            .from('growth_captured_leads')
            .select(
              'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, whale_score, triage_status, trial_provisioned_at, provisioned_venue_id, tool_config'
            )
            .eq('id', qRow.captured_lead_id)
            .limit(1);
          capLead = Array.isArray(capRows) ? capRows[0] || null : null;
        } catch {
          capLead = null;
        }
      }

      const alreadyProvisionedOnLead = Boolean(capLead?.trial_provisioned_at);
      if (capLead) {
        const prevTc =
          capLead.tool_config &&
          typeof capLead.tool_config === 'object' &&
          !Array.isArray(capLead.tool_config)
            ? capLead.tool_config
            : {};
        const nextTc = {
          ...prevTc,
          triageStatus: 'converted',
          whaleScore: 99,
          trialProvisionedAt: prevTc.trialProvisionedAt || nowIso,
          ...(resolvedVenueId ? { provisionedVenueId: resolvedVenueId } : {}),
        };
        await Promise.resolve(
          adm
            .from('growth_captured_leads')
            .update({
              triage_status: 'converted',
              trial_provisioned_at: capLead.trial_provisioned_at || nowIso,
              ...(resolvedVenueId ? { provisioned_venue_id: resolvedVenueId } : {}),
              whale_score: 99,
              tool_config: nextTc,
              updated_at: nowIso,
            })
            .eq('id', capLead.id)
            .select('id')
        ).catch(() => null);
        capLead = { ...capLead, whale_score: 99, triage_status: 'converted', tool_config: nextTc };
      }

      const alertTarget = capLead || qRow;
      if (
        alertTarget &&
        !alreadyProvisionedOnQueue &&
        !alreadyProvisionedOnLead &&
        !skipOwnerAlert &&
        !isSyntheticGrowthRecord(alertTarget)
      ) {
        const notifyHighValueFn =
          growthLifecycleMod.notifyOwnerOnHighValueLead || sendInstantOwnerWhaleAlert;
        if (typeof notifyHighValueFn === 'function') {
          await Promise.resolve(
            notifyHighValueFn(
              adm,
              capLead || {
                id: qRow.captured_lead_id || qRow.id,
                vertical: qRow.vertical || 'poker_clubs',
                organization_name: qRow.organization_name || 'Club Commander Self-Serve Trial',
                city: qRow.city || null,
                state: qRow.state || null,
                whale_score: 99,
                tool_config: {
                  trialProvisionedAt: nowIso,
                  ...(resolvedVenueId ? { provisionedVenueId: resolvedVenueId } : {}),
                },
              },
              { reason: 'commander_trial_provisioned' }
            )
          ).catch(() => null);
        }
      }

      return res.status(200).json({
        ok: true,
        converted: true,
        venueId: resolvedVenueId || null,
      });
    }

    // ── Action: Trojan-Horse Player Venue Demand & B2B Auto-Trigger (#15-demand) ──
    if (body.action === 'express_venue_player_demand') {
      const botCheck = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: null,
        email: body.email,
      });
      if (!botCheck.ok) {
        return res.status(400).json({ ok: false, error: botCheck.error, reason: botCheck.reason });
      }

      const contact = validateAndNormalizeContact({ email: body.email });
      if (!contact.ok || !contact.email) {
        return res.status(400).json({
          ok: false,
          error: contact.error || 'Enter A Valid Player Email Address.',
          ...(contact.suggestion ? { suggestion: contact.suggestion } : {}),
        });
      }

      if (await isContactSuppressed(adm, { email: contact.email })) {
        return res.status(403).json({
          ok: false,
          error: 'This Contact Has Opted Out Of Communications.',
        });
      }

      const cleanVenueId = cleanInt(body.venueId ?? body.venue_id, 1, 100000000);
      let venue = null;
      if (cleanVenueId) {
        try {
          const { data: vRow, error: vErr } = await adm
            .from('poker_venues')
            .select(
              'id, name, slug, city, state, email, website, is_active, is_claimed, commander_enabled, is_suppressed'
            )
            .eq('id', cleanVenueId)
            .maybeSingle();
          if (!vErr && vRow) {
            venue = vRow;
          }
        } catch {
          venue = null;
        }
      }

      const resolvedVenueName = cleanStr(venue?.name || body.venueName, 140);
      const resolvedCity = cleanStr(venue?.city || body.city, 80);
      const rawDemandState = cleanStr(venue?.state || body.state, 32);
      const resolvedState = rawDemandState ? rawDemandState.toUpperCase() : null;
      const rawSlug = cleanStr(
        venue?.slug || body.venueSlug || (cleanVenueId ? `venue-${cleanVenueId}` : null),
        120
      );
      const resolvedSlug = rawSlug
        ? rawSlug.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
        : null;

      if (!resolvedSlug && !resolvedCity) {
        return res.status(400).json({
          ok: false,
          error: 'Venue Or City Is Required To Record Live Game Demand.',
        });
      }

      const citySlug = slugifyDemandToken(resolvedCity || resolvedVenueName, 'general');
      const venueKey = resolvedSlug
        ? `venue:${resolvedSlug}`
        : `city:${citySlug}:${(resolvedState || 'us').toLowerCase()}`;

      const rpcRes = await incrementVenueDemand(adm, {
        venueSlug: resolvedSlug,
        venueName: resolvedVenueName,
        city: resolvedCity || 'Local Area',
        state: resolvedState,
      });

      const rpcObj = Array.isArray(rpcRes) ? rpcRes[0] : rpcRes;
      let demandCount = Number(rpcObj?.player_request_count || 0);

      try {
        const { data: demandRows, error: demandReadErr } = await adm
          .from('growth_venue_demand')
          .select('venue_key, player_request_count')
          .eq('venue_key', venueKey)
          .limit(1);
        const existingDemand =
          !demandReadErr && Array.isArray(demandRows) ? demandRows[0] || null : null;
        if (existingDemand && Number(existingDemand.player_request_count) > 0) {
          demandCount = Math.max(demandCount, Number(existingDemand.player_request_count));
        } else if (!rpcObj) {
          const fallbackCount = Math.max(1, demandCount + 1);
          const nowIso = new Date().toISOString();
          const { data: savedRows } = await adm
            .from('growth_venue_demand')
            .upsert(
              {
                venue_key: venueKey,
                venue_slug: resolvedSlug,
                venue_name: resolvedVenueName,
                city: resolvedCity || 'Local Area',
                state: resolvedState,
                player_request_count: fallbackCount,
                claim_alert_ready: fallbackCount >= 5,
                last_requested_at: nowIso,
              },
              { onConflict: 'venue_key' }
            )
            .select('player_request_count')
            .limit(1);
          const savedDemand = Array.isArray(savedRows) ? savedRows[0] : savedRows;
          demandCount = Math.max(
            fallbackCount,
            Number(savedDemand?.player_request_count || fallbackCount)
          );
        }
      } catch {
        /* keep RPC demandCount */
      }
      demandCount = Math.max(1, demandCount);

      // Persist player opt-in subscription without leaking PII
      try {
        const nowIso = new Date().toISOString();
        const playerContactKey = `venue_alert:${venueKey}:${contact.contactKey}`;
        const { tokenHash } = issueProgressiveCaptureToken(playerContactKey, 'online_players');
        await adm
          .from('growth_captured_leads')
          .upsert(
            {
              capture_token_hash: tokenHash,
              table_code: generateTableCode('online_players'),
              vertical: 'online_players',
              role_type: 'online_player',
              email: contact.email,
              contact_key: playerContactKey,
              organization_name: resolvedVenueName,
              city: resolvedCity,
              state: resolvedState,
              online_opt_in: true,
              step_completed: 1,
              utm_source: 'pnm_venue_player_demand',
              tool_config: {
                ...(cleanVenueId ? { matchedVenueId: String(cleanVenueId), venueId: cleanVenueId } : {}),
                ...(resolvedVenueName ? { matchedVenueName: resolvedVenueName } : {}),
                ...(skipOwnerAlert ? { isSyntheticProbe: true } : {}),
              },
              updated_at: nowIso,
            },
            { onConflict: 'vertical,contact_key' }
          )
          .select('id');
      } catch {
        /* non-blocking player alert subscription upsert */
      }

      // Trojan-Horse B2B Auto-Trigger: when unclaimed venue has email and demand >= 3
      const venueEmail = typeof venue?.email === 'string' ? venue.email.trim() : '';
      if (
        venue &&
        venue.id !== 1996 &&
        venue.is_claimed === false &&
        venue.commander_enabled === false &&
        venue.is_suppressed === false &&
        venueEmail &&
        demandCount >= 3
      ) {
        if (typeof growthLifecycleMod.upsertScrapedLeadAndEnqueueOutreach === 'function') {
          await Promise.resolve(
            growthLifecycleMod.upsertScrapedLeadAndEnqueueOutreach(adm, {
              sourceType: 'player_demand_trigger',
              vertical: 'poker_clubs',
              venueId: venue.id,
              venueSlug: resolvedSlug || null,
              organizationName: venue.name || resolvedVenueName,
              prospectName: venue.name || resolvedVenueName,
              email: venueEmail,
              websiteUrl: venue.website || null,
              sourceUrl: venue.website || null,
              city: venue.city || resolvedCity || null,
              state: venue.state || resolvedState || null,
              metadata: { playerDemandCount: demandCount },
              extraMetadata: {
                extractionMethod: 'mailto',
                playerDemandCount: demandCount,
              },
            })
          ).catch(() => null);
        }
      }

      return res.status(200).json({
        ok: true,
        demandRecorded: true,
        demandCount,
      });
    }

    // ── Action: Ask For A Club Commander Demo ──
    // Two ways in. A visitor with contact details asks directly. A visitor who
    // already holds a room session (token, or the signed-in owner of the lead)
    // asks on that lead.
    if (body.action === 'request_commander_demo') {
      if (!applyRateLimit(req, res, { max: 8, windowMs: 600_000, scope: 'commander-demo' })) return;
      const demoBotCheck = evaluateCaptureBotSignals({
        honeypot: body.website_url || body.honeypot,
        elapsedMs: body.elapsedMs,
        email: body.email,
      });
      if (!demoBotCheck.ok) {
        const wrongEmail = demoBotCheck.reason === 'disposable_email';
        return res.status(400).json({
          error: wrongEmail ? 'Please Use Your Regular Email So We Can Reach You.' : demoBotCheck.error,
          reason: demoBotCheck.reason,
          ...(wrongEmail ? { field: 'email' } : {}),
        });
      }

      const tokenHash = incomingCaptureToken ? hashProgressiveCaptureToken(incomingCaptureToken) : null;
      const rawLeadId = String(body.leadId || '').trim();
      const validLeadId = UUID_RE.test(rawLeadId) ? rawLeadId : null;
      const rawTableCode = String(body.tableCode || '').trim().toUpperCase();
      const validTableCode = TABLE_CODE_RE.test(rawTableCode) ? rawTableCode : null;
      const hasContact = Boolean(String(body.email || '').trim() || String(body.phone || '').trim());

      let provenLeadId = null;
      let sessionError = null;
      if (tokenHash || validLeadId || validTableCode) {
        const authedUser = tokenHash ? null : await resolveAuthenticatedCaptureUser(req, adm);
        if (!tokenHash && !authedUser?.id) {
          sessionError = [403, 'Valid Capture Token Or Authenticated Organizer Session Is Required.'];
        } else {
          let demoQuery = adm.from('growth_captured_leads').select('id, table_code, converted_user_id');
          if (tokenHash) demoQuery = demoQuery.eq('capture_token_hash', tokenHash);
          else if (validLeadId) demoQuery = demoQuery.eq('id', validLeadId);
          else demoQuery = demoQuery.eq('table_code', validTableCode);
          const { data: demoLead, error: demoFindErr } = await demoQuery.limit(1).maybeSingle();
          if (demoFindErr || !demoLead) {
            sessionError = [404, 'Lead Session Not Found For Demo Request.'];
          } else if (tokenHash && validTableCode && demoLead.table_code && demoLead.table_code !== validTableCode) {
            sessionError = [403, 'Capture Token Does Not Match This Table Code.'];
          } else if (!tokenHash && demoLead.converted_user_id !== authedUser.id) {
            sessionError = [403, 'Not Authorized For This Organizer Table Session.'];
          } else {
            provenLeadId = demoLead.id;
          }
        }
      }
      // An expired session never costs us the request while we know who is asking.
      if (sessionError && !hasContact) return res.status(sessionError[0]).json({ error: sessionError[1] });

      let demoContact = null;
      if (!provenLeadId || hasContact) {
        const checkedContact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
        if (checkedContact.ok) demoContact = checkedContact;
        else if (!provenLeadId) {
          const read = readDemoRequest(body, { requireNames: !validTableCode });
          return res.status(400).json({
            error: read.error || checkedContact.error,
            field: read.field || (String(body.email || '').trim() ? 'email' : 'phone'),
            suggestion: checkedContact.suggestion,
          });
        }
      }
      const demo = readDemoRequest(body, {
        requireNames: !provenLeadId && !validTableCode,
        requireContact: !provenLeadId,
      });
      if (demo.error) return res.status(400).json({ error: demo.error, field: demo.field });

      try {
        const saved = await recordCommanderDemoRequest(adm, {
          leadId: provenLeadId,
          contact: demoContact,
          details: demo.value,
          synthetic: skipOwnerAlert,
          sendNotice: sendInstantOwnerWhaleAlert,
        });
        await markOutreachProspectAsked(adm, {
          req,
          body,
          email: demoContact?.email,
          phoneE164: demoContact?.phoneE164,
          leadId: saved.leadId,
          metadata: { demo_requested_at: new Date().toISOString() },
        });
        return res.status(200).json({
          ok: true,
          demoRequested: true,
          alreadyAsked: saved.repeated,
          preferredWindow: demo.value.preferredWindow,
          // Only someone who proved the session learns which room it is.
          ...(provenLeadId ? { leadId: saved.leadId, tableCode: saved.tableCode } : {}),
        });
      } catch (err) {
        try { reportApiError(err, req); } catch { /* noop */ }
        return res.status(500).json({
          error: 'Your Request Was Not Saved. Please Try Again, Or Email support@smarter.poker.',
        });
      }
    }

    // ── Action: Record viral post-capture table/buddy invites ──
    if (body.action === 'record_invite') {
      const tokenHash = hashProgressiveCaptureToken(incomingCaptureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Capture Token Is Required.' });
      }
      const added = cleanInt(body.invitedCount, 1, 50) || 1;
      const { data: existing, error: findErr } = await adm
        .from('growth_captured_leads')
        .select('id, invite_count, table_code')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();
      if (findErr || !existing) {
        return res.status(404).json({ error: 'Capture Session Not Found.' });
      }

      const { data: counterRes, error: rpcErr } = await adm.rpc('fn_growth_increment_event_counters', {
        p_table_code: existing.table_code,
        p_invite_delta: added,
        p_rsvp_delta: 0,
        p_sponsor_delta: 0,
        p_sponsor_slot: null,
      });
      if (rpcErr || !counterRes || counterRes.ok !== true) {
        return res.status(500).json({ error: 'Could Not Update Invite Count.' });
      }
      const nextInvites = Number(counterRes.invite_count || 0);
      return res.status(200).json({
        ok: true,
        inviteCount: nextInvites,
        rewardUnlocked: nextInvites >= 2,
        tableCode: existing.table_code,
      });
    }

    // ── Action: Two-Way Seat RSVP Toggle (IN / OUT with Automatic Waitlist Promotion) ──
    if (body.action === 'rsvp_toggle') {
      const tokenHash = hashProgressiveCaptureToken(incomingCaptureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Capture Token Is Required.' });
      }
      const requestedStatus = body.status === 'declined' ? 'declined' : body.status === 'confirmed' ? 'confirmed' : null;
      if (!requestedStatus) {
        return res.status(400).json({ error: 'Valid RSVP Status (confirmed or declined) Is Required.' });
      }

      const { data: playerLead, error: plErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, parent_table_code, seat_status, contact_key, display_name, assigned_table_number, assigned_seat_number')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (plErr || !playerLead) {
        return res.status(404).json({ error: 'Player Seat Session Not Found.' });
      }

      const rawCode = String(body.tableCode || '').trim().toUpperCase();
      const targetTableCode = TABLE_CODE_RE.test(rawCode)
        ? rawCode
        : (playerLead.parent_table_code || playerLead.table_code);

      if (
        rawCode &&
        playerLead.parent_table_code &&
        playerLead.parent_table_code !== targetTableCode &&
        playerLead.table_code !== targetTableCode
      ) {
        return res.status(403).json({ error: 'Capture Token Does Not Match This Table Code.' });
      }

      let nextStatus = requestedStatus;
      let hostMaxSeats = 9;
      if (targetTableCode) {
        const [
          { data: hostRow, error: hostErr },
          { count: confirmedCount, error: cntErr },
        ] = await Promise.all([
          adm
            .from('growth_captured_leads')
            .select('id, max_seats')
            .eq('table_code', targetTableCode)
            .maybeSingle(),
          adm
            .from('growth_captured_leads')
            .select('id', { count: 'exact', head: true })
            .eq('parent_table_code', targetTableCode)
            .eq('seat_status', 'confirmed')
            .neq('id', playerLead.id),
        ]);
        hostMaxSeats = !hostErr && hostRow?.max_seats ? Number(hostRow.max_seats) : 9;
        if (requestedStatus === 'confirmed' && !cntErr && Number(confirmedCount || 0) >= hostMaxSeats) {
          nextStatus = 'waitlist';
        }
      }

      const { data: updatedPlayer, error: updPlErr } = await adm
        .from('growth_captured_leads')
        .update({
          seat_status: nextStatus,
          ...(nextStatus !== 'confirmed'
            ? { assigned_table_number: null, assigned_seat_number: null }
            : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', playerLead.id)
        .select('id, seat_status')
        .maybeSingle();

      if (updPlErr || !updatedPlayer) {
        return res.status(500).json({ error: 'Failed To Update Seat Status.' });
      }

      let assignedTableNumber = null;
      let assignedSeatNumber = null;
      if (nextStatus === 'confirmed' && targetTableCode) {
        const seatDraw = await computeAndPersistBalancedSeat(adm, {
          parentTableCode: targetTableCode,
          excludeLeadId: playerLead.id,
          playerKey: playerLead.contact_key || playerLead.id,
          displayName: playerLead.display_name || 'Player',
          hostMaxSeats,
          persistTargetLeadId: playerLead.id,
        });
        assignedTableNumber = seatDraw.assignedTableNumber;
        assignedSeatNumber = seatDraw.assignedSeatNumber;
      }

      let promoted = null;
      let rsvpDelta = 0;
      if (playerLead.seat_status === 'confirmed' && nextStatus === 'declined') {
        promoted = await promoteOldestWaitlistPlayer(adm, targetTableCode, hostMaxSeats);
        rsvpDelta = promoted ? 0 : -1;
      } else if (playerLead.seat_status !== 'confirmed' && nextStatus === 'confirmed') {
        rsvpDelta = 1;
      }

      if (rsvpDelta !== 0 && targetTableCode) {
        const { data: cntData, error: cntRpcErr } = await adm.rpc('fn_growth_increment_event_counters', {
          p_table_code: targetTableCode,
          p_invite_delta: 0,
          p_rsvp_delta: rsvpDelta,
          p_sponsor_delta: 0,
          p_sponsor_slot: null,
        });
        if (cntRpcErr) void cntData;
      }

      return res.status(200).json({
        ok: true,
        tableCode: targetTableCode,
        seatStatus: updatedPlayer.seat_status,
        assignedTableNumber,
        assignedSeatNumber,
        promotedLeadId: promoted?.id || null,
      });
    }

    // ── Action: Host Resets Recurring Game Night Roster ──
    if (body.action === 'reset_recurring_roster') {
      const tokenHash = hashProgressiveCaptureToken(incomingCaptureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Host Capture Token Is Required.' });
      }
      const { data: host, error: hostErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, max_seats, recurrence_rule, recurrence_weekday, tool_config')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (hostErr || !host) {
        return res.status(404).json({ error: 'Host Session Not Found.' });
      }

      const maxSeats = Math.max(2, Number(host.max_seats || 9));
      const maxPerTable = resolveMaxPerTable(host.max_seats);
      const { data: rosterRows, error: rosErr } = await adm
        .from('growth_captured_leads')
        .select('id, contact_key, display_name, seat_status, tool_config')
        .eq('parent_table_code', host.table_code)
        .order('created_at', { ascending: true })
        .limit(500);

      if (rosErr) {
        return res.status(500).json({ error: 'Failed To Read Table Roster.' });
      }

      const rows = Array.isArray(rosterRows) ? rosterRows : [];
      const confirmedRowsSlice = rows.slice(0, maxSeats);
      const waitlistRowsSlice = rows.slice(maxSeats);
      const confirmIds = confirmedRowsSlice.map((r) => r.id);
      const waitlistIds = waitlistRowsSlice.map((r) => r.id);
      const nowIso = new Date().toISOString();

      let runningAssignments = [];
      for (const r of confirmedRowsSlice) {
        const pKey = String(r.contact_key || r.id).trim().toLowerCase();
        runningAssignments = assignAndBalanceMultiTableSeats({
          existingAssignments: runningAssignments,
          newPlayer: { playerKey: pKey, displayName: r.display_name || 'Player' },
          maxPerTable,
        }).assignments;
      }
      const seatByKey = new Map(runningAssignments.map((a) => [a.playerKey, a]));

      for (let i = 0; i < confirmedRowsSlice.length; i += 20) {
        const batch = confirmedRowsSlice.slice(i, i + 20);
        const batchResults = await Promise.all(
          batch.map((r) => {
            const pKey = String(r.contact_key || r.id).trim().toLowerCase();
            const seat = seatByKey.get(pKey);
            let clearedTcPatch = {};
            if (
              r.tool_config &&
              typeof r.tool_config === 'object' &&
              !Array.isArray(r.tool_config) &&
              r.tool_config.guestRecapSentAt !== undefined
            ) {
              const nextRowTc = { ...r.tool_config };
              delete nextRowTc.guestRecapSentAt;
              clearedTcPatch = { tool_config: nextRowTc };
            }
            return adm
              .from('growth_captured_leads')
              .update({
                seat_status: 'confirmed',
                assigned_table_number: seat?.tableNumber ?? 1,
                assigned_seat_number: seat?.seatNumber ?? 1,
                rollcall_reminded_at: null,
                recap_sent_at: null,
                ...clearedTcPatch,
                updated_at: nowIso,
              })
              .eq('id', r.id)
              .select('id');
          })
        );
        if (batchResults.some((resItem) => resItem.error || !resItem.data)) {
          return res.status(500).json({ error: 'Failed To Reset Confirmed Seats.' });
        }
      }

      for (let i = 0; i < waitlistIds.length; i += 100) {
        const chunk = waitlistIds.slice(i, i + 100);
        const { data: wUpd, error: wErr } = await adm
          .from('growth_captured_leads')
          .update({
            seat_status: 'waitlist',
            assigned_table_number: null,
            assigned_seat_number: null,
            rollcall_reminded_at: null,
            recap_sent_at: null,
            updated_at: nowIso,
          })
          // in-list: bounded max 100 roster IDs per chunk
          .in('id', chunk)
          .select('id');
        if (wErr || !wUpd) {
          return res.status(500).json({ error: 'Failed To Reset Waitlist Seats.' });
        }
      }

      for (const wRow of waitlistRowsSlice) {
        if (
          wRow?.id &&
          wRow.tool_config &&
          typeof wRow.tool_config === 'object' &&
          !Array.isArray(wRow.tool_config) &&
          wRow.tool_config.guestRecapSentAt !== undefined
        ) {
          const nextWaitTc = { ...wRow.tool_config };
          delete nextWaitTc.guestRecapSentAt;
          const { data: wTcUpd, error: wTcErr } = await adm
            .from('growth_captured_leads')
            .update({ tool_config: nextWaitTc, updated_at: nowIso })
            .eq('id', wRow.id)
            .select('id');
          if (wTcErr) void wTcUpd;
        }
      }

      let hostClearedTcPatch = {};
      if (
        host.tool_config &&
        typeof host.tool_config === 'object' &&
        !Array.isArray(host.tool_config) &&
        host.tool_config.guestRecapSentAt !== undefined
      ) {
        const nextHostTc = { ...host.tool_config };
        delete nextHostTc.guestRecapSentAt;
        hostClearedTcPatch = { tool_config: nextHostTc };
      }

      const { data: hReset, error: hResetErr } = await adm
        .from('growth_captured_leads')
        .update({
          rollcall_reminded_at: null,
          recap_sent_at: null,
          ...hostClearedTcPatch,
          updated_at: nowIso,
        })
        .eq('id', host.id)
        .select('id');
      if (hResetErr) void hReset;

      return res.status(200).json({
        ok: true,
        tableCode: host.table_code,
        confirmedCount: confirmIds.length,
        waitlistCount: waitlistIds.length,
        resetCount: rows.length,
      });
    }

    // ── Action: 1-Click Opted-In CSV/Paste Roster Importer ──
    if (body.action === 'import_roster') {
      const tokenHash = hashProgressiveCaptureToken(incomingCaptureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Host Capture Token Is Required.' });
      }
      if (body.optedInConfirmed !== true) {
        return res.status(400).json({ error: 'You Must Confirm All Imported Contacts Have Opted In.' });
      }
      const rawRosterText = typeof body.rosterText === 'string' ? body.rosterText.slice(0, 60000) : '';
      if (!rawRosterText.trim()) {
        return res.status(400).json({ error: 'Paste At Least One Opted-In Player Email Or Mobile Number.' });
      }

      const { data: host, error: hostErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, vertical, language, contact_key, max_seats, tool_config')
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (hostErr || !host) {
        return res.status(404).json({ error: 'Host Session Not Found.' });
      }

      const parsed = parseOptedInRosterText(rawRosterText, 200);
      let rejectedCount = parsed.rejectedCount;
      const candidateRows = parsed.rows
        .map((r) => ({
          ...r,
          scopedContactKey: `table:${host.table_code}:${r.contactKey}`,
        }))
        .filter((r) => {
          if (r.contactKey === host.contact_key || r.scopedContactKey === host.contact_key) {
            rejectedCount += 1;
            return false;
          }
          return true;
        });

      if (candidateRows.length === 0) {
        return res.status(200).json({
          ok: true,
          importedCount: 0,
          rejectedCount,
          tableCode: host.table_code,
        });
      }

      // Filter out any Do-Not-Contact suppressions in bounded 100-item chunks
      const checkValues = [
        ...new Set(
          candidateRows
            .flatMap((r) => [r.email ? r.email.toLowerCase() : null, r.phoneE164 || null])
            .filter(Boolean)
        ),
      ];
      const suppressedSet = new Set();
      for (let i = 0; i < checkValues.length; i += 100) {
        const chunk = checkValues.slice(i, i + 100);
        const { data: supRows, error: supErr } = await adm
          .from('growth_suppressions')
          .select('normalized_value')
          // in-list: bounded max 100 contact values per chunk
          .in('normalized_value', chunk);
        if (supErr) {
          return res.status(500).json({ error: 'Unable To Verify Contact Suppression List.' });
        }
        for (const s of supRows || []) {
          if (s?.normalized_value) suppressedSet.add(s.normalized_value);
        }
      }

      const unsuppressedRows = [];
      for (const r of candidateRows) {
        const isSup =
          (r.email && suppressedSet.has(r.email.toLowerCase())) ||
          (r.phoneE164 && suppressedSet.has(r.phoneE164));
        if (isSup) {
          rejectedCount += 1;
        } else {
          unsuppressedRows.push(r);
        }
      }

      if (unsuppressedRows.length === 0) {
        return res.status(200).json({
          ok: true,
          importedCount: 0,
          rejectedCount,
          tableCode: host.table_code,
        });
      }

      // Preserve existing table_code if an invitee already exists in this vertical
      const existingByContactKey = new Map();
      const contactKeys = unsuppressedRows.map((r) => r.scopedContactKey);
      for (let i = 0; i < contactKeys.length; i += 100) {
        const chunk = contactKeys.slice(i, i + 100);
        const { data: exRows, error: exErr } = await adm
          .from('growth_captured_leads')
          .select('id, contact_key, table_code, capture_token_hash, seat_status')
          .eq('vertical', host.vertical)
          // in-list: bounded max 100 contact keys per chunk
          .in('contact_key', chunk);
        if (!exErr && Array.isArray(exRows)) {
          for (const ex of exRows) {
            existingByContactKey.set(ex.contact_key, ex);
          }
        }
      }

      const { data: existingConfirmedPeers, error: confPeersErr } = await adm
        .from('growth_captured_leads')
        .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
        .eq('parent_table_code', host.table_code)
        .eq('seat_status', 'confirmed')
        .order('created_at', { ascending: true })
        .limit(500);

      const maxSeats = Math.max(2, Number(host.max_seats || 9));
      const maxPerTable = resolveMaxPerTable(host.max_seats);
      const peersList = !confPeersErr && Array.isArray(existingConfirmedPeers) ? existingConfirmedPeers : [];
      const peerRowByKey = new Map();
      let runningSeatAssignments = [];
      for (const peer of peersList) {
        const pKey = String(peer.contact_key || peer.id).trim().toLowerCase();
        peerRowByKey.set(pKey, peer);
        if (peer.assigned_table_number && peer.assigned_seat_number) {
          runningSeatAssignments.push({
            playerKey: pKey,
            displayName: peer.display_name || 'Player',
            tableNumber: peer.assigned_table_number,
            seatNumber: peer.assigned_seat_number,
          });
        } else {
          runningSeatAssignments = assignAndBalanceMultiTableSeats({
            existingAssignments: runningSeatAssignments,
            newPlayer: { playerKey: pKey, displayName: peer.display_name || 'Player' },
            maxPerTable,
          }).assignments;
        }
      }

      let runningConfirmed = peersList.length;
      let newlyConfirmedDelta = 0;
      const nowIso = new Date().toISOString();

      const rawPayloads = unsuppressedRows.map((r) => {
        const prev = existingByContactKey.get(r.scopedContactKey);
        const alreadyConfirmed = prev?.seat_status === 'confirmed';
        const seatStatus = alreadyConfirmed || runningConfirmed < maxSeats ? 'confirmed' : 'waitlist';
        if (seatStatus === 'confirmed' && !alreadyConfirmed) {
          runningConfirmed += 1;
          newlyConfirmedDelta += 1;
        }
        if (seatStatus === 'confirmed') {
          const pKey = r.scopedContactKey.toLowerCase();
          runningSeatAssignments = assignAndBalanceMultiTableSeats({
            existingAssignments: runningSeatAssignments,
            newPlayer: { playerKey: pKey, displayName: r.name || 'Player' },
            maxPerTable,
          }).assignments;
        }
        const hostLogicalVertical =
          host.tool_config?.verticalSubtype === 'creators' ? 'creators' : host.vertical;
        return {
          capture_token_hash:
            prev?.capture_token_hash ||
            issueProgressiveCaptureToken(r.scopedContactKey, host.vertical).tokenHash,
          table_code: prev?.table_code || generateTableCode(hostLogicalVertical),
          vertical: host.vertical,
          role_type: 'table_player',
          language: normalizeGrowthLang(host.language),
          email: r.email,
          phone_e164: r.phoneE164,
          contact_key: r.scopedContactKey,
          display_name: r.name,
          parent_table_code: host.table_code,
          seat_status: seatStatus,
          step_completed: 1,
          updated_at: nowIso,
        };
      });

      const finalSeatByKey = new Map(runningSeatAssignments.map((a) => [a.playerKey, a]));
      const upsertPayloads = rawPayloads.map((item) => {
        if (item.seat_status !== 'confirmed') {
          return { ...item, assigned_table_number: null, assigned_seat_number: null };
        }
        const seat = finalSeatByKey.get(item.contact_key.toLowerCase());
        return {
          ...item,
          assigned_table_number: seat?.tableNumber ?? 1,
          assigned_seat_number: seat?.seatNumber ?? 1,
        };
      });

      const importingKeySet = new Set(upsertPayloads.map((u) => u.contact_key.toLowerCase()));
      for (const finalSeat of runningSeatAssignments) {
        if (importingKeySet.has(finalSeat.playerKey)) continue;
        const peer = peerRowByKey.get(finalSeat.playerKey);
        if (
          peer &&
          (peer.assigned_table_number !== finalSeat.tableNumber ||
            peer.assigned_seat_number !== finalSeat.seatNumber)
        ) {
          const { data: peerUpd, error: peerErr } = await adm
            .from('growth_captured_leads')
            .update({
              assigned_table_number: finalSeat.tableNumber,
              assigned_seat_number: finalSeat.seatNumber,
              updated_at: nowIso,
            })
            .eq('id', peer.id)
            .select('id');
          if (peerErr) void peerUpd;
        }
      }

      let importedCount = 0;
      for (let i = 0; i < upsertPayloads.length; i += 100) {
        const chunk = upsertPayloads.slice(i, i + 100);
        const { data: savedRows, error: upErr } = await adm
          .from('growth_captured_leads')
          .upsert(chunk, { onConflict: 'vertical,contact_key' })
          .select('id');
        if (upErr || !savedRows) {
          return res.status(500).json({ error: 'Failed To Import Opted-In Roster.' });
        }
        importedCount += savedRows.length;
      }

      if (importedCount > 0) {
        const { data: cntData, error: cntErr } = await adm.rpc('fn_growth_increment_event_counters', {
          p_table_code: host.table_code,
          p_invite_delta: importedCount,
          p_rsvp_delta: host.vertical === 'charities' ? newlyConfirmedDelta : 0,
          p_sponsor_delta: 0,
          p_sponsor_slot: null,
        });
        if (cntErr) void cntData;
      }

      return res.status(200).json({
        ok: true,
        importedCount,
        rejectedCount,
        tableCode: host.table_code,
      });
    }

    const step = Number(body.step) === 2 ? 2 : 1;

    // ── STEP 2: Progressive Enrichment Authenticated By Capture Token ──
    if (step === 2) {
      const tokenHash = hashProgressiveCaptureToken(incomingCaptureToken);
      if (!tokenHash) {
        return res.status(400).json({ error: 'Valid Capture Token Is Required For Step 2.' });
      }

      const { data: lead, error: leadErr } = await adm
        .from('growth_captured_leads')
        .select(
          'id, vertical, role_type, table_code, display_name, organization_name, city, state, email, phone_e164, sms_opt_in, contact_key, expected_players, table_count, converted_user_id, converted_at, dealer_referral_code, vendor_rfp_requested, vendor_rfp_matched_at, meta_capi_qualified_sent_at, tool_config'
        )
        .eq('capture_token_hash', tokenHash)
        .maybeSingle();

      if (leadErr || !lead) {
        return res.status(404).json({ error: 'Capture Session Expired Or Not Found.' });
      }

      let effectiveEmail = lead.email || null;
      let effectivePhone = lead.phone_e164 || null;
      if (
        (typeof body.email === 'string' && body.email.trim()) ||
        (typeof body.phone === 'string' && body.phone.trim())
      ) {
        const step2BotCheck = evaluateCaptureBotSignals({
          honeypot: body.website_url || body.honeypot,
          elapsedMs: null,
          email: body.email || '',
        });
        if (!step2BotCheck.ok) {
          return res.status(400).json({ error: step2BotCheck.error, reason: step2BotCheck.reason });
        }
        const step2Contact = validateAndNormalizeContact({
          email: typeof body.email === 'string' && body.email.trim() ? body.email : effectiveEmail,
          phone: typeof body.phone === 'string' && body.phone.trim() ? body.phone : effectivePhone,
        });
        if (!step2Contact.ok) {
          return res.status(400).json({ error: step2Contact.error, suggestion: step2Contact.suggestion });
        }
        const supChecks = [step2Contact.email, step2Contact.phoneE164].filter(Boolean);
        if (supChecks.length > 0) {
          const { data: supHit, error: supErr } = await adm
            .from('growth_suppressions')
            .select('id')
            // in-list: bounded max 2 normalized email/phone values on Step-2 enrichment
            .in('normalized_value', supChecks)
            .limit(1);
          if (supErr) {
            return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
          }
          if (Array.isArray(supHit) && supHit.length > 0) {
            return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
          }
        }
        effectiveEmail = step2Contact.email || effectiveEmail;
        effectivePhone = step2Contact.phoneE164 || effectivePhone;
      }

      const authedUser = await resolveAuthenticatedCaptureUser(req, adm);
      const existingTc =
        lead.tool_config && typeof lead.tool_config === 'object' && !Array.isArray(lead.tool_config)
          ? lead.tool_config
          : {};
      const incomingTc =
        body.toolConfig && typeof body.toolConfig === 'object' && !Array.isArray(body.toolConfig)
          ? body.toolConfig
          : {};
      const logicalVertical =
        existingTc.verticalSubtype === 'creators' ||
        body.vertical === 'creators' ||
        incomingTc.verticalSubtype === 'creators' ||
        body.roleType === 'creator_partner'
          ? 'creators'
          : lead.vertical;

      const requestedRole = ALLOWED_ROLES.has(body.roleType) ? body.roleType : undefined;
      const dbRoleType = requestedRole ? toDbGrowthRoleType(requestedRole, logicalVertical) : undefined;
      const orgName = cleanStr(body.organizationName ?? incomingTc.organizationName, 140) || lead.organization_name;
      const city = cleanStr(body.city ?? incomingTc.city ?? incomingTc.leagueCity, 80) || lead.city;
      const rawStep2State = cleanStr(
        body.state ?? incomingTc.state ?? incomingTc.stateGuideCode ?? incomingTc.leagueState,
        32
      );
      const state = (rawStep2State ? rawStep2State.toUpperCase() : null) || lead.state;
      const expectedPlayersVal =
        cleanInt(body.expectedPlayers ?? incomingTc.expectedPlayers, 1, 100000) ?? lead.expected_players;
      const tableCountVal =
        cleanInt(body.tableCount ?? incomingTc.tableCount, 1, 2000) ?? lead.table_count;
      const rawStep2EventDate = body.eventDate ?? incomingTc.eventDate;
      const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(rawStep2EventDate || ''))
        ? String(rawStep2EventDate)
        : null;
      const derivedMonth = eventDate
        ? Number(eventDate.slice(5, 7))
        : detectEventMonthAndAnniversary(
            String(body.notes ?? incomingTc.notes ?? ''),
            cleanInt(body.eventMonth ?? incomingTc.eventMonth, 1, 12)
          ).eventMonth;
      const resolvedEventTitle2 = cleanStr(body.eventTitle ?? incomingTc.eventTitle, 160);
      const rawIsPublic2 =
        typeof body.isPublic === 'boolean'
          ? body.isPublic
          : typeof incomingTc.isPublic === 'boolean'
            ? incomingTc.isPublic
            : undefined;

      const prizeMode = cleanPrizeMode(body.prizeMode);
      const creatorReferralInput = cleanCreatorCode(body.creatorReferralCode || body.creatorCode);
      const dealerReferralCode =
        creatorReferralInput || cleanDealerCode(body.dealerReferralCode);
      const maxSeats = cleanInt(body.maxSeats, 2, 2000);
      const recurrenceRule = ALLOWED_RECURRENCE.has(body.recurrenceRule) ? body.recurrenceRule : undefined;
      const recurrenceWeekday = cleanInt(body.recurrenceWeekday, 0, 6);

      const matchedVenue = await matchPokerVenueForLead(adm, {
        organizationName: orgName,
        venueSlug: body.venueSlug,
        venueName: body.venueName,
        city,
        state,
      });

      const b2bScore = classifyB2BDomainAndScore({
        email: effectiveEmail,
        vertical: logicalVertical,
        roleType: requestedRole || existingTc.roleSubtype || lead.role_type,
        organizationName: orgName,
        expectedPlayers: expectedPlayersVal,
        tableCount: tableCountVal,
        stepCompleted: 2,
        matchedVenue:
          matchedVenue ||
          (existingTc.matchedVenueId || existingTc.matchedVenueName
            ? { id: existingTc.matchedVenueId, name: existingTc.matchedVenueName }
            : null),
      });

      // Monotonic B2B domain tier & whaleScore upgrades (never downgrade Step-1 signal!)
      const incomingEmailTier = effectiveEmail ? classifyEmailDomainTier(effectiveEmail) : { emailDomain: null, b2bDomainTier: 'freemail' };
      const prevTier = existingTc.b2bDomainTier || 'freemail';
      const candidateTier =
        rankB2BDomainTier(incomingEmailTier.b2bDomainTier) >= rankB2BDomainTier(b2bScore.b2bDomainTier)
          ? incomingEmailTier.b2bDomainTier
          : b2bScore.b2bDomainTier;
      const finalB2BDomainTier =
        rankB2BDomainTier(candidateTier) >= rankB2BDomainTier(prevTier) ? candidateTier : prevTier;
      const finalEmailDomain =
        rankB2BDomainTier(candidateTier) >= rankB2BDomainTier(prevTier)
          ? (incomingEmailTier.emailDomain || b2bScore.emailDomain || existingTc.emailDomain || null)
          : (existingTc.emailDomain || incomingEmailTier.emailDomain || b2bScore.emailDomain || null);
      const prevWhaleScore = Number.isFinite(Number(existingTc.whaleScore))
        ? Number(existingTc.whaleScore)
        : 0;
      const finalWhaleScore = Math.max(prevWhaleScore, b2bScore.whaleScore);

      let creatorCode = existingTc.creatorCode || existingTc.creatorReferralCode || null;
      if (logicalVertical === 'creators') {
        creatorCode = await ensureCreatorPartnerCardForUser(adm, {
          userId: authedUser?.id || lead.converted_user_id || null,
          displayName: cleanStr(body.displayName, 120) || lead.display_name || orgName,
          city,
          state,
          preferredCode:
            creatorCode ||
            (CREATOR_CODE_RE.test(lead.dealer_referral_code || '') ? lead.dealer_referral_code : null),
        });
      }

      const calculatorPayload =
        body.calculatorPayload && typeof body.calculatorPayload === 'object' && !Array.isArray(body.calculatorPayload)
          ? body.calculatorPayload
          : existingTc.calculatorPayload || null;

      // Deep-preserve protected Step-1 tool_config attributes while merging incoming Step-2 toolConfig
      const sanitizedIncomingTc = withoutDemoKeys(incomingTc);
      for (const protectedKey of PROTECTED_STEP1_TOOL_KEYS) {
        if (existingTc[protectedKey] !== undefined && existingTc[protectedKey] !== null) {
          delete sanitizedIncomingTc[protectedKey];
        }
      }

      const mergedConfig = {
        ...existingTc,
        ...sanitizedIncomingTc,
      };
      if (body.prizeMode) mergedConfig.prizeMode = prizeMode;
      if (logicalVertical === 'creators') mergedConfig.verticalSubtype = 'creators';
      if (requestedRole === 'creator_partner' || logicalVertical === 'creators') {
        mergedConfig.roleSubtype = 'creator_partner';
      }
      mergedConfig.emailDomain = finalEmailDomain;
      mergedConfig.b2bDomainTier = finalB2BDomainTier;
      mergedConfig.whaleScore = finalWhaleScore;
      if (matchedVenue?.id != null) {
        mergedConfig.matchedVenueId = String(matchedVenue.id);
      } else if (existingTc.matchedVenueId != null) {
        mergedConfig.matchedVenueId = existingTc.matchedVenueId;
      }
      if (matchedVenue?.name) {
        mergedConfig.matchedVenueName = matchedVenue.name;
      } else if (existingTc.matchedVenueName) {
        mergedConfig.matchedVenueName = existingTc.matchedVenueName;
      }
      const resolvedCreatorRef =
        creatorCode ||
        creatorReferralInput ||
        existingTc.creatorCode ||
        existingTc.creatorReferralCode ||
        null;
      if (resolvedCreatorRef) {
        mergedConfig.creatorCode = resolvedCreatorRef;
        mergedConfig.creatorReferralCode = resolvedCreatorRef;
      }
      if (existingTc.firstTouchUtm) {
        mergedConfig.firstTouchUtm = existingTc.firstTouchUtm;
      } else if (body.utmSource || body.utmMedium || body.utmCampaign) {
        mergedConfig.firstTouchUtm = {
          utmSource: cleanStr(body.utmSource, 80),
          utmMedium: cleanStr(body.utmMedium, 80),
          utmCampaign: cleanStr(body.utmCampaign, 120),
          utmContent: cleanStr(body.utmContent, 120),
        };
      }
      if (calculatorPayload) mergedConfig.calculatorPayload = calculatorPayload;
      if (body.channelHandle) mergedConfig.channelHandle = cleanStr(body.channelHandle, 80);
      if (body.channelUrl) mergedConfig.channelUrl = cleanStr(body.channelUrl, 240);
      if (body.primaryPlatform) mergedConfig.primaryPlatform = cleanStr(body.primaryPlatform, 40);
      if (body.audienceSizeBucket) mergedConfig.audienceSizeBucket = cleanStr(body.audienceSizeBucket, 40);

      const rawStep2Circuit = body.circuitCode !== undefined ? body.circuitCode : incomingTc.circuitCode;
      if (rawStep2Circuit !== undefined) {
        mergedConfig.circuitCode =
          rawStep2Circuit === '' || rawStep2Circuit === null
            ? null
            : (normalizeCircuitCode(rawStep2Circuit) || existingTc.circuitCode || null);
      } else if (existingTc.circuitCode) {
        mergedConfig.circuitCode = normalizeCircuitCode(existingTc.circuitCode);
      }

      const rawStep2PublicLeague =
        typeof body.isPublicLeague === 'boolean'
          ? body.isPublicLeague
          : typeof incomingTc.isPublicLeague === 'boolean'
            ? incomingTc.isPublicLeague
            : undefined;
      if (rawStep2PublicLeague !== undefined) {
        mergedConfig.isPublicLeague = rawStep2PublicLeague;
      } else if (typeof existingTc.isPublicLeague === 'boolean') {
        mergedConfig.isPublicLeague = existingTc.isPublicLeague;
      } else if (logicalVertical === 'bar_leagues') {
        mergedConfig.isPublicLeague = true;
      }

      const resolvedLeagueCity2 =
        cleanStr(body.leagueCity ?? incomingTc.leagueCity, 80) ||
        (mergedConfig.isPublicLeague && city ? city : null) ||
        existingTc.leagueCity ||
        null;
      if (resolvedLeagueCity2) mergedConfig.leagueCity = resolvedLeagueCity2;

      const rawLeagueState2 = cleanStr(body.leagueState ?? incomingTc.leagueState, 32);
      const resolvedLeagueState2 =
        (rawLeagueState2 ? rawLeagueState2.toUpperCase() : null) ||
        (mergedConfig.isPublicLeague && state ? state.toUpperCase() : null) ||
        existingTc.leagueState ||
        null;
      if (resolvedLeagueState2) mergedConfig.leagueState = resolvedLeagueState2;

      const resolvedSpots2 =
        cleanInt(body.qualifyingSpots ?? incomingTc.qualifyingSpots, 1, 500) ??
        (Number.isFinite(Number(existingTc.qualifyingSpots))
          ? Math.max(1, Math.min(500, Math.round(Number(existingTc.qualifyingSpots))))
          : null);
      if (resolvedSpots2 !== null) mergedConfig.qualifyingSpots = resolvedSpots2;

      const rawChampDate2 = body.championshipDate ?? incomingTc.championshipDate;
      if (typeof rawChampDate2 === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawChampDate2.trim())) {
        mergedConfig.championshipDate = rawChampDate2.trim();
      } else if (existingTc.championshipDate) {
        mergedConfig.championshipDate = existingTc.championshipDate;
      }

      if (!mergedConfig.triageStatus) {
        mergedConfig.triageStatus = authedUser?.id || lead.converted_user_id ? 'converted' : 'new';
      }

      if (body.vendorRfpNotes !== undefined || incomingTc.vendorRfpNotes !== undefined) {
        const cleanNotes = cleanStr(body.vendorRfpNotes ?? incomingTc.vendorRfpNotes, 500);
        if (cleanNotes) mergedConfig.vendorRfpNotes = cleanNotes;
      }
      const rfpTables = cleanInt(
        body.rfpTablesCount ?? body.tablesNeeded ?? incomingTc.rfpTablesCount ?? incomingTc.tablesNeeded,
        1,
        500
      );
      if (rfpTables !== null) {
        mergedConfig.rfpTablesCount = rfpTables;
        mergedConfig.tablesNeeded = rfpTables;
      }
      const rfpDealers = cleanInt(
        body.rfpDealersCount ?? body.dealersNeeded ?? incomingTc.rfpDealersCount ?? incomingTc.dealersNeeded,
        1,
        500
      );
      if (rfpDealers !== null) {
        mergedConfig.rfpDealersCount = rfpDealers;
        mergedConfig.dealersNeeded = rfpDealers;
      }
      const step2TargetRaise = cleanInt(
        body.targetRaiseDollars ??
          body.target_raise_dollars ??
          incomingTc.targetRaiseDollars ??
          incomingTc.target_raise_dollars,
        0,
        50000000
      );
      if (step2TargetRaise !== null) {
        mergedConfig.targetRaiseDollars = step2TargetRaise;
      }
      if (resolvedEventTitle2) mergedConfig.eventTitle = resolvedEventTitle2;
      if (eventDate) mergedConfig.eventDate = eventDate;
      if (rawIsPublic2 !== undefined) mergedConfig.isPublic = rawIsPublic2;
      if (city) mergedConfig.city = city;
      if (state) mergedConfig.state = state;

      const incomingHostPin2 = body.hostPin !== undefined ? body.hostPin : incomingTc.hostPin;
      if (incomingHostPin2 !== undefined) {
        if (incomingHostPin2 === '' || incomingHostPin2 === null) {
          delete mergedConfig.hostPinHash;
        } else {
          const hashedPin2 = hashHostPin(incomingHostPin2);
          if (hashedPin2) mergedConfig.hostPinHash = hashedPin2;
        }
      }
      delete mergedConfig.hostPin;
      delete mergedConfig.assistantPin;

      const step2VendorRfpRequested = Boolean(
        mergedConfig.requestVendorRfp ||
          incomingTc.requestVendorRfp ||
          body.vendorRfpRequested ||
          body.requestVendorRfp ||
          lead.vendor_rfp_requested
      );
      if (step2VendorRfpRequested) {
        mergedConfig.requestVendorRfp = true;
      }
      const sanitizedStep2Sponsors = sanitizeCaptureSponsorBanners(
        body.sponsorBanners ?? body.sponsor_banners ?? incomingTc.sponsorBanners ?? incomingTc.sponsor_banners
      );
      if (sanitizedStep2Sponsors) {
        mergedConfig.sponsorBanners = sanitizedStep2Sponsors;
      } else if (Array.isArray(existingTc.sponsorBanners) && existingTc.sponsorBanners.length > 0) {
        mergedConfig.sponsorBanners = existingTc.sponsorBanners;
      }

      const nowIso = new Date().toISOString();
      if (skipOwnerAlert) {
        mergedConfig.isSyntheticProbe = true;
        mergedConfig.hourlyDigestIncludedAt = mergedConfig.hourlyDigestIncludedAt || nowIso;
      }
      const step2DbTriage = NATIVE_CAPTURED_TRIAGE_STATUSES.includes(mergedConfig.triageStatus)
        ? mergedConfig.triageStatus
        : 'new';
      const patch = {
        step_completed: 2,
        display_name: cleanStr(body.displayName, 120) ?? undefined,
        organization_name: orgName ?? undefined,
        city: city ?? undefined,
        state: state ?? undefined,
        postal_code: cleanStr(body.postalCode, 20) ?? undefined,
        expected_players: expectedPlayersVal ?? undefined,
        table_count: tableCountVal ?? undefined,
        event_date: eventDate ?? undefined,
        event_month: derivedMonth ?? undefined,
        preferred_game: cleanStr(body.preferredGame, 60) ?? undefined,
        whale_score: Math.max(0, Math.min(100, Math.round(Number(finalWhaleScore) || 40))),
        triage_status: step2DbTriage,
        vendor_rfp_requested: step2VendorRfpRequested,
        tool_config: mergedConfig,
        updated_at: nowIso,
      };
      if (effectiveEmail && effectiveEmail !== lead.email) patch.email = effectiveEmail;
      if (effectivePhone && effectivePhone !== lead.phone_e164) patch.phone_e164 = effectivePhone;
      if (dbRoleType) patch.role_type = dbRoleType;
      if (body.language !== undefined) patch.language = normalizeGrowthLang(body.language);
      if (resolvedCreatorRef || dealerReferralCode) {
        patch.dealer_referral_code = resolvedCreatorRef || dealerReferralCode;
      }
      if (maxSeats !== null) patch.max_seats = maxSeats;
      if (recurrenceRule) patch.recurrence_rule = recurrenceRule;
      if (recurrenceWeekday !== null) patch.recurrence_weekday = recurrenceWeekday;
      if (typeof body.smsOptIn === 'boolean') patch.sms_opt_in = body.smsOptIn;
      if (typeof body.onlineOptIn === 'boolean') patch.online_opt_in = body.onlineOptIn;
      if (authedUser?.id && !lead.converted_user_id) {
        patch.converted_user_id = authedUser.id;
        patch.converted_at = lead.converted_at || nowIso;
      }

      const { data: updated, error: updErr } = await adm
        .from('growth_captured_leads')
        .update(patch)
        .eq('id', lead.id)
        .select('id, vertical, table_code, step_completed, organization_name, city, state, sms_opt_in, converted_user_id')
        .maybeSingle();

      if (updErr || !updated) {
        return res.status(500).json({ error: 'Failed To Save Step 2 Details.' });
      }

      if (city || body.venueSlug || matchedVenue?.slug) {
        await incrementVenueDemand(adm, {
          venueSlug: body.venueSlug || matchedVenue?.slug,
          venueName: body.venueName || matchedVenue?.name || orgName,
          city,
          state,
        });
      }

      let charityPage = null;
      let charityNewlyCreated = false;
      const isSyntheticStep2 =
        skipOwnerAlert ||
        Boolean(mergedConfig.isSyntheticProbe) ||
        isSyntheticGrowthRecord({
          table_code: lead.table_code,
          organization_name: orgName,
          event_title: resolvedEventTitle2,
          display_name: cleanStr(body.displayName, 120) || lead.display_name,
          email: effectiveEmail,
          contact_key: lead.contact_key,
          cobrand_vendor_name: cleanStr(body.cobrandVendorName ?? incomingTc.cobrandVendorName, 120),
          tool_config: mergedConfig,
        });
      const effectiveCharityIsPublic =
        rawIsPublic2 === false || isSyntheticStep2 ? false : true;

      if (
        (lead.vertical === 'charities' || body.createCharityPage === true) &&
        (orgName || resolvedEventTitle2)
      ) {
        const expectedPlayers = cleanInt(body.expectedPlayers ?? incomingTc.expectedPlayers, 10, 5000) || 60;
        const buyIn = cleanInt(body.buyIn ?? incomingTc.buyIn, 20, 5000) || 100;
        const tableSponsorDollars =
          cleanInt(body.tableSponsorDollars ?? incomingTc.tableSponsorDollars, 0, 25000) || 250;
        const durationHours = Math.max(
          2,
          Math.min(7, Number(body.durationHours ?? incomingTc.durationHours) || 3.5)
        );
        const plan = calculateCharityPlan({
          expectedPlayers,
          buyIn,
          durationHours,
          tableSponsorPrice: tableSponsorDollars,
          prizeMode,
        });
        const resolvedCharityRaise =
          Number(mergedConfig.targetRaiseDollars) > 0
            ? Number(mergedConfig.targetRaiseDollars)
            : plan.netCharityRaise;
        const cobrandVendor = cleanStr(body.cobrandVendorName ?? incomingTc.cobrandVendorName, 120);

        const { data: existingCharity, error: exCharErr } = await adm
          .from('growth_charity_events')
          .select('id, slug, table_code')
          .eq('table_code', lead.table_code)
          .maybeSingle();

        if (!exCharErr && existingCharity?.slug) {
          const { data: updChar, error: updCharErr } = await adm
            .from('growth_charity_events')
            .update({
              organization_name: orgName || 'Charity Poker Fundraiser',
              event_title: resolvedEventTitle2 || `${orgName || 'Annual'} Charity Poker Night`,
              city,
              state,
              event_date: eventDate,
              event_month: derivedMonth,
              target_raise_dollars: resolvedCharityRaise,
              suggested_buyin_dollars: buyIn,
              table_sponsor_dollars: tableSponsorDollars,
              expected_players: expectedPlayers,
              duration_hours: durationHours,
              cobrand_vendor_name: cobrandVendor,
              online_warmup_enabled: body.onlineWarmupEnabled !== false,
              prize_mode: plan.prizeMode,
              blind_structure: plan.blindLevels,
              ...(rawIsPublic2 !== undefined || isSyntheticStep2
                ? { is_public: effectiveCharityIsPublic }
                : {}),
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingCharity.id)
            .select('slug, table_code, prize_mode')
            .maybeSingle();
          if (!updCharErr && updChar) charityPage = updChar;
        } else {
          const slug = slugifyCharityEvent(orgName || resolvedEventTitle2, city || '');
          const { data: insChar, error: insCharErr } = await adm
            .from('growth_charity_events')
            .insert({
              slug,
              table_code: lead.table_code,
              organizer_lead_id: lead.id,
              organization_name: orgName || 'Charity Poker Fundraiser',
              event_title: resolvedEventTitle2 || `${orgName || 'Annual'} Charity Poker Night`,
              city,
              state,
              event_date: eventDate,
              event_month: derivedMonth,
              target_raise_dollars: resolvedCharityRaise,
              suggested_buyin_dollars: buyIn,
              table_sponsor_dollars: tableSponsorDollars,
              expected_players: expectedPlayers,
              duration_hours: durationHours,
              cobrand_vendor_name: cobrandVendor,
              online_warmup_enabled: body.onlineWarmupEnabled !== false,
              prize_mode: plan.prizeMode,
              blind_structure: plan.blindLevels,
              is_public: effectiveCharityIsPublic,
            })
            .select('slug, table_code, prize_mode')
            .maybeSingle();
          if (!insCharErr && insChar) {
            charityPage = insChar;
            charityNewlyCreated = true;
          }
        }
      }

      if (charityNewlyCreated && charityPage?.slug) {
        const postCreateTasks = [
          sendGrowthCaptureReceipt(adm, {
            req,
            leadId: updated.id,
            step: 2,
            vertical: logicalVertical,
            email: effectiveEmail,
            phoneE164: effectivePhone,
            smsOptIn: Boolean(updated.sms_opt_in),
            contactKey: lead.contact_key,
            tableCode: updated.table_code,
            charitySlug: charityPage.slug,
            displayName: cleanStr(body.displayName, 120),
          }).catch(() => null),
        ];
        if (effectiveCharityIsPublic && !skipOwnerAlert && !isSyntheticStep2) {
          postCreateTasks.push(
            submitToIndexNow([`https://smarter.poker/charity/${charityPage.slug}`], {
              timeoutMs: 3500,
            }).catch(() => null)
          );
        }
        await Promise.all(postCreateTasks);
      }

      let vendorRfpMatchSummary = null;
      if (step2VendorRfpRequested) {
        vendorRfpMatchSummary = await matchVendorRfpProvidersAndAlert(
          adm,
          {
            ...lead,
            ...updated,
            state: updated.state || state || lead.state || null,
            city: updated.city || city || lead.city || null,
            email: effectiveEmail,
            phone_e164: effectivePhone,
            vendor_rfp_requested: true,
            tool_config: mergedConfig,
          },
          { skipOwnerAlert }
        ).catch(() => ({
          requested: true,
          state: (updated.state || state || lead.state || '').toUpperCase() || null,
          matchedVendorsCount: 0,
          matchedDealersCount: 0,
        }));
      }

      const isInstitutionalOrB2B = Boolean(finalB2BDomainTier && finalB2BDomainTier !== 'freemail');
      const newlyWhaleEligible =
        finalWhaleScore >= 70 || isInstitutionalOrB2B || b2bScore.isWhaleAlertEligible;

      if (!skipOwnerAlert && !step2VendorRfpRequested && !existingTc.ownerAlertedAt && newlyWhaleEligible) {
        await sendInstantOwnerWhaleAlert(
          adm,
          { ...lead, ...updated, email: effectiveEmail, phone_e164: effectivePhone, tool_config: mergedConfig },
          { reason: 'new_whale_capture' }
        ).catch(() => null);
      }

      if (
        !skipOwnerAlert &&
        !isSyntheticStep2 &&
        !lead.meta_capi_qualified_sent_at &&
        typeof growthLifecycleMod.emitGrowthQualifiedLeadCapiOnce === 'function'
      ) {
        await growthLifecycleMod
          .emitGrowthQualifiedLeadCapiOnce(
            adm,
            {
              ...lead,
              ...updated,
              email: effectiveEmail,
              phone_e164: effectivePhone,
              tool_config: mergedConfig,
            },
            { trigger: 'step2_completed' }
          )
          .catch(() => null);
      }

      if (Array.isArray(mergedConfig.sponsorBanners) && mergedConfig.sponsorBanners.length > 0) {
        await Promise.resolve(
          adm
            .from('growth_live_clocks')
            .upsert(
              {
                table_code: updated.table_code,
                vertical: toDbGrowthVertical(logicalVertical),
                event_title:
                  resolvedEventTitle2 ||
                  orgName ||
                  'Charity Poker Gala Smart TV Clock',
                max_seats: maxSeats || expectedPlayersVal || 63,
                sponsor_banners: mergedConfig.sponsorBanners,
                updated_at: nowIso,
              },
              { onConflict: 'table_code' }
            )
            .select('table_code')
        ).catch(() => null);
      }

      return res.status(200).json({
        ok: true,
        leadId: updated.id,
        tableCode: updated.table_code,
        vertical: logicalVertical,
        stepCompleted: 2,
        whaleScore: finalWhaleScore,
        b2bDomainTier: finalB2BDomainTier,
        emailDomain: finalEmailDomain,
        matchedVenueId: mergedConfig.matchedVenueId || null,
        matchedVenueName: matchedVenue?.name || mergedConfig.matchedVenueName || null,
        creatorCode: resolvedCreatorRef || null,
        circuitCode: mergedConfig.circuitCode || null,
        isPublicLeague: Boolean(mergedConfig.isPublicLeague),
        leagueCity: mergedConfig.leagueCity || null,
        leagueState: mergedConfig.leagueState || null,
        qualifyingSpots: mergedConfig.qualifyingSpots || 9,
        championshipDate: mergedConfig.championshipDate || null,
        vendorRfpRequested: step2VendorRfpRequested,
        ...(vendorRfpMatchSummary ? { vendorRfpMatchSummary } : {}),
        fastUnlocked: Boolean(updated.converted_user_id),
        tableTentUrl: `/table-tent/${updated.table_code}`,
        tableScanUrl: `/table-scan/${updated.table_code}`,
        charitySlug: charityPage ? charityPage.slug : null,
        charityEventUrl: charityPage ? `/charity/${charityPage.slug}` : null,
      });
    }

    // ── STEP 1: Fast Contact Capture With Anti-Bot Gate & Seat Cap Enforcement ──
    const botCheck = evaluateCaptureBotSignals({
      honeypot: body.website_url || body.honeypot,
      elapsedMs: body.elapsedMs,
      email: body.email,
    });
    if (!botCheck.ok) {
      return res.status(400).json({
        error: botCheck.error,
        reason: botCheck.reason,
      });
    }

    const incomingStep1Tc =
      body.toolConfig && typeof body.toolConfig === 'object' && !Array.isArray(body.toolConfig)
        ? body.toolConfig
        : {};
    const logicalVertical =
      body.vertical === 'creators' ||
      incomingStep1Tc.verticalSubtype === 'creators' ||
      body.roleType === 'creator_partner'
        ? 'creators'
        : ALLOWED_VERTICALS.includes(body.vertical)
          ? body.vertical
          : 'home_games';
    const dbVertical = toDbGrowthVertical(logicalVertical);
    const language = normalizeGrowthLang(body.language);
    const contact = validateAndNormalizeContact({ email: body.email, phone: body.phone });
    if (!contact.ok) {
      return res.status(400).json({
        error: contact.error,
        suggestion: contact.suggestion,
      });
    }

    const cleanEmail = contact.email ? contact.email.trim().toLowerCase() : '';
    if (Boolean(body?.isSyntheticProbe) || isSyntheticDeliverabilityProbeEmail(cleanEmail)) {
      const syntheticCode = generateTableCode(logicalVertical);
      return res.status(200).json({
        ok: true,
        syntheticProbe: true,
        isSyntheticProbe: true,
        leadId: null,
        tableCode: syntheticCode,
        vertical: logicalVertical,
        stepCompleted: 1,
        tableTentUrl: `/table-tent/${syntheticCode}`,
        tableScanUrl: `/table-scan/${syntheticCode}`,
        tvClockUrl: `/tv/${syntheticCode}`,
      });
    }

    // Check Do-Not-Contact suppressions
    const suppressionValues = [
      contact.email ? contact.email : null,
      contact.phoneE164 ? contact.phoneE164 : null,
    ].filter(Boolean);

    if (suppressionValues.length > 0) {
      const { data: suppressed, error: supErr } = await adm
        .from('growth_suppressions')
        .select('id')
        // in-list: bounded max 2 normalized email/phone contact values
        .in('normalized_value', suppressionValues)
        .limit(1);
      if (supErr) {
        return res.status(500).json({ error: 'Unable To Verify Contact Preferences.' });
      }
      if (Array.isArray(suppressed) && suppressed.length > 0) {
        return res.status(403).json({ error: 'This Contact Has Opted Out Of Communications.' });
      }
    }

    const authedUser = await resolveAuthenticatedCaptureUser(req, adm);
    const rawParentCode = String(body.parentTableCode || '').trim().toUpperCase();
    const parentTableCode = TABLE_CODE_RE.test(rawParentCode) ? rawParentCode : null;
    const effectiveContactKey = parentTableCode
      ? `table:${parentTableCode}:${contact.contactKey}`
      : contact.contactKey;

    // Preserve table_code if this contact already captured in this DB vertical (scoped per parentTableCode for guests)
    const { data: existingLead, error: exErr } = await adm
      .from('growth_captured_leads')
      .select(
        'id, table_code, capture_token_hash, step_completed, invite_count, seat_status, display_name, organization_name, email, phone_e164, sms_opt_in, receipt_sent_at, converted_user_id, converted_at, dealer_referral_code, vendor_rfp_requested, vendor_rfp_matched_at, tool_config'
      )
      .eq('vertical', dbVertical)
      .eq('contact_key', effectiveContactKey)
      .maybeSingle();

    if (exErr) {
      return res.status(500).json({ error: 'Unable To Check Existing Lead Record.' });
    }

    // A room card can carry "I also want a demo". That is a demo request like any
    // other: it is saved on its own, whatever happens to the rest of the capture.
    const demoWithCapture =
      incomingStep1Tc.commanderDemoRequested === true && dbVertical === 'poker_clubs' && !parentTableCode;
    const saveDemoWithCapture = async () => {
      const demo = readDemoRequest(body, { requireNames: false });
      if (demo.error) return false;
      try {
        await recordCommanderDemoRequest(adm, {
          contact,
          details: demo.value,
          synthetic: skipOwnerAlert,
          sendNotice: sendInstantOwnerWhaleAlert,
        });
        return true;
      } catch (err) {
        try { reportApiError(err, req); } catch { /* noop */ }
        return false;
      }
    };

    // Host Session Takeover Guard: an unauthenticated Step-1 submission matching an already-configured
    // Step-2 or PIN-protected host, or one an account already owns, NEVER rotates capture_token_hash or overwrites host settings.
    const existingHasHostProtection =
      Boolean(existingLead) &&
      !parentTableCode &&
      (Number(existingLead.step_completed) === 2 ||
        Boolean(existingLead.converted_user_id) ||
        Boolean(existingLead.tool_config?.clockMetadata?.host_pin_hash) ||
        Boolean(existingLead.tool_config?.hostPinHash));
    const isAuthenticatedOwnerOfLead = Boolean(
      authedUser?.id &&
        existingLead?.converted_user_id &&
        authedUser.id === existingLead.converted_user_id
    );

    if (existingHasHostProtection && !isAuthenticatedOwnerOfLead) {
      await sendGrowthCaptureReceipt(adm, {
        req,
        leadId: existingLead.id,
        step: 1,
        vertical: logicalVertical,
        email: existingLead.email || contact.email,
        phoneE164: existingLead.phone_e164 || contact.phoneE164,
        smsOptIn: Boolean(existingLead.sms_opt_in),
        contactKey: contact.contactKey,
        tableCode: existingLead.table_code,
        charitySlug: null,
        displayName: existingLead.display_name || cleanStr(body.displayName, 120),
        existingLead,
        toolConfig: incomingStep1Tc,
      }).catch(() => null);

      return res.status(200).json({
        ok: true,
        existingProtectedSession: true,
        receiptResent: true,
        leadId: existingLead.id,
        tableCode: existingLead.table_code,
        vertical: logicalVertical,
        stepCompleted: existingLead.step_completed,
        tableTentUrl: `/table-tent/${existingLead.table_code}`,
        tableScanUrl: `/table-scan/${existingLead.table_code}`,
        ...(demoWithCapture ? { demoRequested: await saveDemoWithCapture() } : {}),
      });
    }

    const tableCode = existingLead?.table_code || generateTableCode(logicalVertical);
    // A guest's seat keeps the key of the phone that took it; a host who stopped after Step 1 gets a new one.
    const { holdsKey, captureToken, tokenHash } = keyForSavedContact({
      contactKey: effectiveContactKey,
      vertical: dbVertical,
      existing: parentTableCode ? existingLead : null,
      presentedToken: incomingCaptureToken,
    });
    const incomingSourceTool =
      typeof incomingStep1Tc.sourceTool === 'string'
        ? incomingStep1Tc.sourceTool.trim().toLowerCase()
        : '';
    const isOrganizerCalculatorCapture = ORGANIZER_CALCULATOR_TOOLS.has(incomingSourceTool);
    const requestedRole = ALLOWED_ROLES.has(body.roleType)
      ? body.roleType
      : isOrganizerCalculatorCapture
        ? ORGANIZER_ROLE_BY_VERTICAL[logicalVertical] || 'host'
        : logicalVertical === 'creators'
          ? 'creator_partner'
          : 'player';
    const dbRoleType = toDbGrowthRoleType(requestedRole, logicalVertical);
    const refCode = REF_CODE_RE.test(String(body.ref || '').trim()) ? String(body.ref).trim() : null;
    const { refPlayer: cleanRefPlayer, refHandle: cleanRefHandle } =
      extractCaptureRefPlayerAndHandle(body, incomingStep1Tc);

    const creatorReferralInput = cleanCreatorCode(body.creatorReferralCode || body.creatorCode);
    const dealerReferralCode = creatorReferralInput || cleanDealerCode(body.dealerReferralCode);
    const maxSeats = cleanInt(body.maxSeats, 2, 2000) ?? 9;
    const recurrenceRule = ALLOWED_RECURRENCE.has(body.recurrenceRule) ? body.recurrenceRule : 'none';
    const recurrenceWeekday = cleanInt(body.recurrenceWeekday, 0, 6);
    const prizeMode = cleanPrizeMode(body.prizeMode);

    let seatStatus = 'confirmed';
    let assignedTableNumber = null;
    let assignedSeatNumber = null;
    const cleanDisplayName = cleanStr(body.displayName, 120);

    if (parentTableCode) {
      let confirmedQuery = adm
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .eq('parent_table_code', parentTableCode)
        .eq('seat_status', 'confirmed');
      if (existingLead?.id) {
        confirmedQuery = confirmedQuery.neq('id', existingLead.id);
      }
      const [
        { data: parentHost, error: phErr },
        { count: confirmedCount, error: confErr },
      ] = await Promise.all([
        adm
          .from('growth_captured_leads')
          .select('id, max_seats')
          .eq('table_code', parentTableCode)
          .maybeSingle(),
        confirmedQuery,
      ]);
      const hostMaxSeats = !phErr && parentHost?.max_seats ? Number(parentHost.max_seats) : 9;
      seatStatus = !confErr && Number(confirmedCount || 0) >= hostMaxSeats ? 'waitlist' : 'confirmed';

      if (seatStatus === 'confirmed') {
        const seatDraw = await computeAndPersistBalancedSeat(adm, {
          parentTableCode,
          excludeLeadId: existingLead?.id || null,
          playerKey: effectiveContactKey,
          displayName: cleanDisplayName || 'Player',
          hostMaxSeats,
          persistTargetLeadId: null,
        });
        assignedTableNumber = seatDraw.assignedTableNumber;
        assignedSeatNumber = seatDraw.assignedSeatNumber;
      }
    }

    const city = cleanStr(body.city ?? incomingStep1Tc.city ?? incomingStep1Tc.leagueCity, 80);
    const rawState1 = cleanStr(
      body.state ?? incomingStep1Tc.state ?? incomingStep1Tc.stateGuideCode ?? incomingStep1Tc.leagueState,
      32
    );
    const state = rawState1 ? rawState1.toUpperCase() : null;
    const orgName = cleanStr(body.organizationName ?? incomingStep1Tc.organizationName, 140);
    const expectedPlayersVal = cleanInt(
      body.expectedPlayers ??
        incomingStep1Tc.expectedPlayers ??
        (isOrganizerCalculatorCapture
          ? incomingStep1Tc.players ?? incomingStep1Tc.entries ?? incomingStep1Tc.playerCount
          : undefined),
      1,
      100000
    );
    const tableCountVal = cleanInt(body.tableCount ?? incomingStep1Tc.tableCount, 1, 2000);
    const rawStep1EventDate = body.eventDate ?? incomingStep1Tc.eventDate;
    const step1EventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(rawStep1EventDate || ''))
      ? String(rawStep1EventDate)
      : null;
    const step1EventMonth = step1EventDate
      ? Number(step1EventDate.slice(5, 7))
      : detectEventMonthAndAnniversary(
          String(body.notes ?? incomingStep1Tc.notes ?? ''),
          cleanInt(body.eventMonth ?? incomingStep1Tc.eventMonth, 1, 12)
        ).eventMonth;
    const step1EventTitle = cleanStr(body.eventTitle ?? incomingStep1Tc.eventTitle, 160);
    const rawStep1IsPublic =
      typeof body.isPublic === 'boolean'
        ? body.isPublic
        : typeof incomingStep1Tc.isPublic === 'boolean'
          ? incomingStep1Tc.isPublic
          : undefined;
    const existingTc =
      existingLead?.tool_config && typeof existingLead.tool_config === 'object' && !Array.isArray(existingLead.tool_config)
        ? existingLead.tool_config
        : {};

    const matchedVenue = await matchPokerVenueForLead(adm, {
      organizationName: orgName,
      venueSlug: body.venueSlug,
      venueName: body.venueName,
      city,
      state,
    });

    const effectiveStep = existingLead?.step_completed === 2 || authedUser?.id ? 2 : 1;
    const b2bScore = classifyB2BDomainAndScore({
      email: contact.email,
      vertical: logicalVertical,
      roleType: requestedRole,
      organizationName: orgName,
      expectedPlayers: expectedPlayersVal,
      tableCount: tableCountVal,
      stepCompleted: effectiveStep,
      matchedVenue,
    });

    let creatorCode = existingTc.creatorCode || null;
    if (logicalVertical === 'creators') {
      creatorCode = await ensureCreatorPartnerCardForUser(adm, {
        userId: authedUser?.id || existingLead?.converted_user_id || null,
        displayName: cleanDisplayName || orgName,
        city,
        state,
        preferredCode:
          creatorCode ||
          (CREATOR_CODE_RE.test(existingLead?.dealer_referral_code || '')
            ? existingLead.dealer_referral_code
            : null),
      });
    }

    const calculatorPayload =
      body.calculatorPayload && typeof body.calculatorPayload === 'object' && !Array.isArray(body.calculatorPayload)
        ? body.calculatorPayload
        : existingTc.calculatorPayload || null;

    const rawIncomingStep1Tc =
      body.toolConfig && typeof body.toolConfig === 'object' && !Array.isArray(body.toolConfig)
        ? withoutDemoKeys(body.toolConfig)
        : {};
    if (existingLead) {
      for (const protectedKey of PROTECTED_STEP1_TOOL_KEYS) {
        delete rawIncomingStep1Tc[protectedKey];
      }
    } else {
      delete rawIncomingStep1Tc.isSyntheticProbe;
    }
    const toolConfig = { ...existingTc, ...rawIncomingStep1Tc };
    if (body.prizeMode) toolConfig.prizeMode = prizeMode;
    if (logicalVertical === 'creators') toolConfig.verticalSubtype = 'creators';
    if (requestedRole === 'creator_partner' || logicalVertical === 'creators') {
      toolConfig.roleSubtype = 'creator_partner';
    }
    const prevTierRank = rankB2BDomainTier(existingTc.b2bDomainTier || 'freemail');
    const nextTierRank = rankB2BDomainTier(b2bScore.b2bDomainTier);
    toolConfig.emailDomain =
      nextTierRank >= prevTierRank
        ? (b2bScore.emailDomain || existingTc.emailDomain || null)
        : (existingTc.emailDomain || b2bScore.emailDomain || null);
    toolConfig.b2bDomainTier =
      nextTierRank >= prevTierRank
        ? b2bScore.b2bDomainTier
        : (existingTc.b2bDomainTier || b2bScore.b2bDomainTier);
    const resolvedStep1WhaleScore = Math.max(
      Number.isFinite(Number(existingTc.whaleScore)) ? Number(existingTc.whaleScore) : 0,
      b2bScore.whaleScore
    );
    toolConfig.whaleScore = resolvedStep1WhaleScore;
    if (matchedVenue?.id != null) toolConfig.matchedVenueId = String(matchedVenue.id);
    if (matchedVenue?.name) toolConfig.matchedVenueName = matchedVenue.name;
    if (creatorCode || creatorReferralInput) {
      toolConfig.creatorCode = creatorCode || creatorReferralInput;
      toolConfig.creatorReferralCode = creatorCode || creatorReferralInput;
    }
    if (!toolConfig.firstTouchUtm && (body.utmSource || body.utmMedium || body.utmCampaign)) {
      toolConfig.firstTouchUtm = {
        utmSource: cleanStr(body.utmSource, 80),
        utmMedium: cleanStr(body.utmMedium, 80),
        utmCampaign: cleanStr(body.utmCampaign, 120),
        utmContent: cleanStr(body.utmContent, 120),
      };
    }
    if (calculatorPayload) toolConfig.calculatorPayload = calculatorPayload;
    if (body.channelHandle) toolConfig.channelHandle = cleanStr(body.channelHandle, 80);
    if (body.channelUrl) toolConfig.channelUrl = cleanStr(body.channelUrl, 240);
    if (body.primaryPlatform) toolConfig.primaryPlatform = cleanStr(body.primaryPlatform, 40);
    if (body.audienceSizeBucket) toolConfig.audienceSizeBucket = cleanStr(body.audienceSizeBucket, 40);

    const step1Circuit = normalizeCircuitCode(body.circuitCode ?? incomingStep1Tc.circuitCode ?? existingTc.circuitCode);
    if (step1Circuit) toolConfig.circuitCode = step1Circuit;

    const step1PublicLeague =
      typeof body.isPublicLeague === 'boolean'
        ? body.isPublicLeague
        : typeof incomingStep1Tc.isPublicLeague === 'boolean'
          ? incomingStep1Tc.isPublicLeague
          : typeof existingTc.isPublicLeague === 'boolean'
            ? existingTc.isPublicLeague
            : logicalVertical === 'bar_leagues'
              ? true
              : undefined;
    if (step1PublicLeague !== undefined) toolConfig.isPublicLeague = step1PublicLeague;

    const step1LeagueCity =
      cleanStr(body.leagueCity ?? incomingStep1Tc.leagueCity, 80) ||
      (toolConfig.isPublicLeague && city ? city : null) ||
      existingTc.leagueCity ||
      null;
    if (step1LeagueCity) toolConfig.leagueCity = step1LeagueCity;

    const rawStep1LeagueState = cleanStr(body.leagueState ?? incomingStep1Tc.leagueState, 32);
    const step1LeagueState =
      (rawStep1LeagueState ? rawStep1LeagueState.toUpperCase() : null) ||
      (toolConfig.isPublicLeague && state ? state.toUpperCase() : null) ||
      existingTc.leagueState ||
      null;
    if (step1LeagueState) toolConfig.leagueState = step1LeagueState;

    const step1Spots =
      cleanInt(body.qualifyingSpots ?? incomingStep1Tc.qualifyingSpots, 1, 500) ??
      (Number.isFinite(Number(existingTc.qualifyingSpots))
        ? Math.max(1, Math.min(500, Math.round(Number(existingTc.qualifyingSpots))))
        : null);
    if (step1Spots !== null) toolConfig.qualifyingSpots = step1Spots;

    const rawStep1ChampDate = body.championshipDate ?? incomingStep1Tc.championshipDate;
    if (typeof rawStep1ChampDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawStep1ChampDate.trim())) {
      toolConfig.championshipDate = rawStep1ChampDate.trim();
    } else if (existingTc.championshipDate) {
      toolConfig.championshipDate = existingTc.championshipDate;
    }

    if (!toolConfig.triageStatus) {
      toolConfig.triageStatus = authedUser?.id || existingLead?.converted_user_id ? 'converted' : 'new';
    }

    if (body.vendorRfpNotes !== undefined || incomingStep1Tc.vendorRfpNotes !== undefined) {
      const cleanNotes1 = cleanStr(body.vendorRfpNotes ?? incomingStep1Tc.vendorRfpNotes, 500);
      if (cleanNotes1) toolConfig.vendorRfpNotes = cleanNotes1;
    }
    const step1RfpTables = cleanInt(
      body.rfpTablesCount ?? body.tablesNeeded ?? incomingStep1Tc.rfpTablesCount ?? incomingStep1Tc.tablesNeeded,
      1,
      500
    );
    if (step1RfpTables !== null) {
      toolConfig.rfpTablesCount = step1RfpTables;
      toolConfig.tablesNeeded = step1RfpTables;
    }
    const step1RfpDealers = cleanInt(
      body.rfpDealersCount ?? body.dealersNeeded ?? incomingStep1Tc.rfpDealersCount ?? incomingStep1Tc.dealersNeeded,
      1,
      500
    );
    if (step1RfpDealers !== null) {
      toolConfig.rfpDealersCount = step1RfpDealers;
      toolConfig.dealersNeeded = step1RfpDealers;
    }
    const step1TargetRaise = cleanInt(
      body.targetRaiseDollars ??
        body.target_raise_dollars ??
        incomingStep1Tc.targetRaiseDollars ??
        incomingStep1Tc.target_raise_dollars,
      0,
      50000000
    );
    if (step1TargetRaise !== null) {
      toolConfig.targetRaiseDollars = step1TargetRaise;
    }
    if (step1EventTitle) toolConfig.eventTitle = step1EventTitle;
    if (step1EventDate) toolConfig.eventDate = step1EventDate;
    if (rawStep1IsPublic !== undefined) toolConfig.isPublic = rawStep1IsPublic;
    if (city) toolConfig.city = city;
    if (state) toolConfig.state = state;

    const incomingHostPin1 = body.hostPin !== undefined ? body.hostPin : incomingStep1Tc.hostPin;
    if (incomingHostPin1 !== undefined) {
      if (incomingHostPin1 === '' || incomingHostPin1 === null) {
        delete toolConfig.hostPinHash;
      } else {
        const hashedPin1 = hashHostPin(incomingHostPin1);
        if (hashedPin1) toolConfig.hostPinHash = hashedPin1;
      }
    }
    delete toolConfig.hostPin;
    delete toolConfig.assistantPin;

    const step1VendorRfpRequested = Boolean(
      toolConfig.requestVendorRfp ||
        incomingStep1Tc.requestVendorRfp ||
        body.vendorRfpRequested ||
        body.requestVendorRfp ||
        existingLead?.vendor_rfp_requested
    );
    if (step1VendorRfpRequested) {
      toolConfig.requestVendorRfp = true;
    }
    if (cleanRefPlayer && !toolConfig.ref_player) {
      toolConfig.ref_player = cleanRefPlayer;
      toolConfig.refPlayer = cleanRefPlayer;
    }
    if (cleanRefHandle && !toolConfig.ref_handle) {
      toolConfig.ref_handle = cleanRefHandle;
      toolConfig.refHandle = cleanRefHandle;
    }
    const sanitizedStep1Sponsors = sanitizeCaptureSponsorBanners(
      body.sponsorBanners ??
        body.sponsor_banners ??
        incomingStep1Tc.sponsorBanners ??
        incomingStep1Tc.sponsor_banners
    );
    if (sanitizedStep1Sponsors) {
      toolConfig.sponsorBanners = sanitizedStep1Sponsors;
    }

    const nowIso = new Date().toISOString();
    if (skipOwnerAlert) {
      toolConfig.isSyntheticProbe = true;
      toolConfig.hourlyDigestIncludedAt = toolConfig.hourlyDigestIncludedAt || nowIso;
    }
    const convertedUserId = existingLead?.converted_user_id || authedUser?.id || null;
    const convertedAt = existingLead?.converted_at || (authedUser?.id ? nowIso : null);
    if (convertedUserId && toolConfig.triageStatus !== 'suppressed') {
      toolConfig.triageStatus = 'converted';
    }
    const step1DbTriage = NATIVE_CAPTURED_TRIAGE_STATUSES.includes(toolConfig.triageStatus)
      ? toolConfig.triageStatus
      : 'new';

    const rowPayload = {
      capture_token_hash: tokenHash,
      table_code: tableCode,
      vertical: dbVertical,
      role_type: dbRoleType,
      language,
      email: contact.email,
      phone_e164: contact.phoneE164,
      contact_key: effectiveContactKey,
      display_name: holdsKey ? cleanDisplayName : existingLead.display_name,
      organization_name: orgName,
      city,
      state,
      postal_code: cleanStr(body.postalCode, 20),
      ...(expectedPlayersVal !== null ? { expected_players: expectedPlayersVal } : {}),
      ...(tableCountVal !== null ? { table_count: tableCountVal } : {}),
      ...(step1EventDate ? { event_date: step1EventDate } : {}),
      ...(step1EventMonth ? { event_month: step1EventMonth } : {}),
      preferred_game: cleanStr(body.preferredGame, 60),
      whale_score: Math.max(0, Math.min(100, Math.round(Number(resolvedStep1WhaleScore) || 40))),
      triage_status: step1DbTriage,
      vendor_rfp_requested: step1VendorRfpRequested,
      tool_config: toolConfig,
      sms_opt_in: Boolean(body.smsOptIn),
      online_opt_in: Boolean(body.onlineOptIn),
      step_completed: effectiveStep,
      source_ref_code:
        refCode ||
        (cleanRefPlayer ? `ref_player:${cleanRefPlayer}` : existingLead?.source_ref_code || null),
      parent_table_code: parentTableCode,
      dealer_referral_code: creatorCode || dealerReferralCode || existingLead?.dealer_referral_code || null,
      ...(convertedUserId ? { converted_user_id: convertedUserId, converted_at: convertedAt } : {}),
      max_seats: maxSeats,
      recurrence_rule: recurrenceRule,
      recurrence_weekday: recurrenceWeekday,
      seat_status: seatStatus,
      ...(parentTableCode
        ? {
            assigned_table_number: assignedTableNumber,
            assigned_seat_number: assignedSeatNumber,
          }
        : {}),
      utm_source: cleanStr(body.utmSource, 80),
      utm_medium: cleanStr(body.utmMedium, 80),
      utm_campaign: cleanStr(body.utmCampaign, 120),
      utm_content: cleanStr(body.utmContent, 120),
      landing_path: cleanStr(body.landingPath, 200),
      updated_at: nowIso,
    };

    const { data: savedLead, error: saveErr } = await adm
      .from('growth_captured_leads')
      .upsert(rowPayload, { onConflict: 'vertical,contact_key' })
      .select(
        'id, table_code, vertical, step_completed, invite_count, seat_status, assigned_table_number, assigned_seat_number, converted_user_id'
      )
      .maybeSingle();

    if (saveErr || !savedLead) {
      return res.status(500).json({ error: 'Failed To Capture Lead.' });
    }

    // Credit parent table RSVP counter when a new child player joins confirmed
    if (
      parentTableCode &&
      !(existingLead && existingLead.seat_status === 'confirmed') &&
      seatStatus === 'confirmed'
    ) {
      const { data: evCnt, error: evCntErr } = await adm.rpc('fn_growth_increment_event_counters', {
        p_table_code: parentTableCode,
        p_invite_delta: 0,
        p_rsvp_delta: 1,
        p_sponsor_delta: 0,
        p_sponsor_slot: null,
      });
      if (evCntErr) void evCnt;
    }

    const calculatorClockSeed = !parentTableCode
      ? buildCalculatorLiveClockSeed(toolConfig, {
          expectedPlayersVal,
          maxSeats,
        })
      : null;
    const hasStep1Sponsors =
      Array.isArray(toolConfig.sponsorBanners) && toolConfig.sponsorBanners.length > 0;
    if ((calculatorClockSeed || hasStep1Sponsors) && !parentTableCode) {
      await Promise.resolve(
        adm
          .from('growth_live_clocks')
          .upsert(
            {
              table_code: savedLead.table_code,
              vertical: dbVertical,
              event_title:
                step1EventTitle ||
                orgName ||
                'Live Smart TV Poker Clock',
              max_seats: calculatorClockSeed?.max_seats || maxSeats,
              ...(calculatorClockSeed || {}),
              ...(hasStep1Sponsors ? { sponsor_banners: toolConfig.sponsorBanners } : {}),
              updated_at: nowIso,
            },
            { onConflict: 'table_code' }
          )
          .select('table_code')
      ).catch(() => null);
    }

    // Credit social outbound/inbound lead attribution when `?ref=lf_...` is present
    if (refCode) {
      const { data: attributedRows, error: attrErr } = await adm
        .from('growth_social_leads')
        .update({
          status: 'captured',
          captured_at: new Date().toISOString(),
          captured_lead_id: savedLead.id,
          updated_at: new Date().toISOString(),
        })
        .eq('ref_code', refCode)
        .select('id');
      if (attrErr) {
        void attributedRows;
      }
    }

    // Increment local Poker Club Reverse-Demand counter via atomic RPC
    let demandSignal = null;
    if (city || body.venueSlug || matchedVenue?.slug) {
      demandSignal = await incrementVenueDemand(adm, {
        venueSlug: body.venueSlug || matchedVenue?.slug,
        venueName: body.venueName || matchedVenue?.name || body.organizationName,
        city,
        state,
      });
    }

    // Non-blocking transactional receipt email / opt-in SMS (5-min cooldown enforced, keyed by sourceTool)
    await sendGrowthCaptureReceipt(adm, {
      req,
      leadId: savedLead.id,
      step: 1,
      vertical: logicalVertical,
      email: contact.email,
      phoneE164: contact.phoneE164,
      smsOptIn: Boolean(body.smsOptIn),
      contactKey: contact.contactKey,
      tableCode: savedLead.table_code,
      charitySlug: null,
      displayName: cleanDisplayName,
      existingLead,
      toolConfig,
    }).catch(() => null);

    let step1VendorRfpMatchSummary = null;
    if (step1VendorRfpRequested && !parentTableCode) {
      step1VendorRfpMatchSummary = await matchVendorRfpProvidersAndAlert(
        adm,
        {
          ...rowPayload,
          id: savedLead.id,
          table_code: savedLead.table_code,
        },
        { skipOwnerAlert }
      ).catch(() => ({
        requested: true,
        state: state ? state.toUpperCase() : null,
        matchedVendorsCount: 0,
        matchedDealersCount: 0,
      }));
    }

    // Real-time owner whale alert (atomic DB lock + skipOwnerAlert guard for synthetic E2E probes)
    const demoSaved = demoWithCapture ? await saveDemoWithCapture() : null;
    if (
      !skipOwnerAlert &&
      !step1VendorRfpRequested &&
      b2bScore.isWhaleAlertEligible &&
      !parentTableCode &&
      !demoSaved // the demo notice already told the owner about this room
    ) {
      await sendInstantOwnerWhaleAlert(
        adm,
        {
          ...rowPayload,
          id: savedLead.id,
          table_code: savedLead.table_code,
        },
        { reason: 'new_whale_capture' }
      ).catch(() => null);
    }

    return res.status(200).json({
      ok: true,
      ...(holdsKey ? { leadId: savedLead.id, captureToken } : { alreadyCheckedIn: true }),
      tableCode: savedLead.table_code,
      vertical: logicalVertical,
      stepCompleted: savedLead.step_completed,
      inviteCount: savedLead.invite_count || 0,
      seatStatus: savedLead.seat_status || seatStatus,
      assignedTableNumber: savedLead.assigned_table_number ?? assignedTableNumber,
      assignedSeatNumber: savedLead.assigned_seat_number ?? assignedSeatNumber,
      whaleScore: b2bScore.whaleScore,
      b2bDomainTier: b2bScore.b2bDomainTier,
      emailDomain: b2bScore.emailDomain,
      matchedVenueId: matchedVenue?.id != null ? String(matchedVenue.id) : null,
      matchedVenueName: matchedVenue?.name || null,
      creatorCode: creatorCode || null,
      circuitCode: toolConfig.circuitCode || null,
      isPublicLeague: Boolean(toolConfig.isPublicLeague),
      leagueCity: toolConfig.leagueCity || null,
      leagueState: toolConfig.leagueState || null,
      qualifyingSpots: toolConfig.qualifyingSpots || 9,
      championshipDate: toolConfig.championshipDate || null,
      vendorRfpRequested: step1VendorRfpRequested,
      ...(step1VendorRfpMatchSummary ? { vendorRfpMatchSummary: step1VendorRfpMatchSummary } : {}),
      ...(demoWithCapture ? { demoRequested: demoSaved } : {}),
      fastUnlocked: Boolean(savedLead.converted_user_id),
      convertedUserId: savedLead.converted_user_id || null,
      tableTentUrl: `/table-tent/${savedLead.table_code}`,
      tableScanUrl: `/table-scan/${savedLead.table_code}`,
      demandSignal,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
