/**
 * Growth Event Lifecycle, Instant Whale Alerting, Hourly Public Harvester,
 * Morning Outreach Playbook & Guest Pocket-Clock VAPID Web Push Engine
 * ============================================================================
 * Pure server-only helper (zero extra Next.js API routes) mapped 100% onto
 * the live-installed Postgres schema (`tool_config` jsonb on
 * `growth_captured_leads`, `admin_notes` structured metadata plus native
 * digest timestamp columns on `growth_social_leads`, and
 * `growth_dealer_ambassadors`).
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { OWNER_USER_ID } from '../acquisition/ownerNewUserAlert.mjs';
import { checkBulkMailDnsForDomain, resendApiKey } from '../email/resendAccount.mjs';
import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { POSTAL_ADDRESS as CANONICAL_POSTAL_ADDRESS } from '../email/postalAddress.mjs';
export { CANONICAL_POSTAL_ADDRESS };
import { LETTERS, letterKind, writeLetter } from './outreachLetters.server.mjs';
import { exactEmailPattern } from '../security/exactEmailPattern.mjs';
import { inSendHours } from '../promoCampaigns/sendRules.mjs';
import { guardSmsSend } from '../smsSendGuard.mjs';
import { isPushConfigured, sendWebPush } from '../push/web-push.js';
import {
  hashEmailForCrm,
  sendMetaCrmConversion,
  splitFullName,
} from '../meta/conversionsApi.mjs';
import { hashPhoneForLeadMatch } from '../meta/leadPhoneMatch.mjs';
import {
  CLUB_JAQK_VENUE_ID,
  getClubJaqkPublicSandboxSnapshot,
  runClubJaqk24x7FloorHeartbeatFromHub,
} from './clubJaqkSandbox.server.mjs';
import * as autonomousLeadScraperMod from './autonomousLeadScraper.server.mjs';
import {
  BLOCKED_DEPARTMENT_EMAIL_LOCAL_PARTS,
  GENERIC_SINGLE_TOKEN_VENUE_WORDS,
  PARKED_OR_SINKHOLE_MX_PATTERNS,
  PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION,
  SPORTS_MEDIA_AND_GAMBLING_AFFILIATE_DOMAINS,
  backfillUnqueuedPokerVenues,
  buildScrapedEmailDomEvidence,
  classifyVenueDirectoryHygiene,
  crawlHarvestedLeadsForDirectContacts,
  crawlUnclaimedPokerVenuesForOutreach,
  crawlUpcomingPokerSeriesForOutreach,
  decodeCloudflareEmailHex,
  detectPeakFloorCrunchSignal,
  discoverDirectWebOrganizerWebsites,
  discoverProPublicaCharityPokerOrganizers,
  extractContactsFromOrgHtml,
  fetchPublicOrgWebsiteSafe,
  hasRecentOrganizationOutreachCooldown,
  isAttributableOutreachEmail,
  isBlockedDepartmentEmailLocalPart,
  isBlockedSportsMediaOrAffiliateDomain,
  isEligibleScrapedOutreachEmail,
  isNewsOrAggregatorUrl,
  isParkedOrSinkholeMxExchange,
  isSafePublicCrawlUrl,
  normalizeOrganizationCooldownKey,
  organizationCooldownKeysMatch,
  resolveMissingPokerVenueWebsites,
  runAutonomousMultiSourceLeadScraper,
  upsertScrapedLeadAndEnqueueOutreach,
  verifyEmailDomainMxRecords,
  verifyEntityMatchesDiscoveredDomain,
  verifyPreSendOutreachMailbox,
  verifyRecipientDomainMx,
  websiteWasProved,
} from './autonomousLeadScraper.server.mjs';
import {
  AGILE_PLANNING_POKER_NOISE_RE,
  NEWS_ORGANIZER_HARVEST_QUERIES,
  OFFLINE_SMS_KEYWORD_VERTICALS,
  UNAMBIGUOUS_US_POKER_LOCATIONS,
  US_POKER_METRO_ROTATION_SHARDS,
  VERTICAL_CONFIG,
  buildClubArenaWarmupUrl,
  buildGovernanceSafeSocialDraft,
  buildPersonalizedProspectJaqkUrl,
  buildPersonalizedStartAssetPath,
  buildPoweredByOrganizerUrl,
  calculateCharityPlan,
  cleanXmlOrHtmlToPlainText,
  describeExploredCommanderSurfaces,
  detectEventMonthAndAnniversary,
  detectSocialLeadUrgency,
  draftLeadMessages,
  enrichCharityLeadWithProPublica501c3,
  extractGeoFromPokerText,
  extractOrganizationTitleFromLead,
  generateRefCode,
  generateSixCharLiveClockCode,
  generateTableCode,
  harvestPublicCreatorYoutubeLeads,
  harvestPublicNewsOrganizerLeads,
  runsAGame,
  inferOrganizerHarvestVertical,
  isAgilePlanningPokerNoise,
  isAutonomousScraperCapturedRow,
  isNonPokerHarvestNoise,
  isSyntheticDeliverabilityProbeEmail,
  isSyntheticGrowthRecord,
  isSyntheticOrInternalLeadContact,
  normalizeCommanderDemoSurfaceToken,
  normalizeHandle,
  normalizePhoneE164,
  normalizeUsStateCode,
  parseOfflineToOnlineSmsKeyword,
  parseSocialLeadMeta,
  projectCapturedLeadRow,
  projectSocialLeadRow,
  resolveCommercialOrCharityVertical,
  resolveVerticalClubJaqkDemoPath,
  sanitizeHttpUrl,
  scoreSocialLead,
  selectHourlyMetroQueryShard,
  serializeSocialLeadMeta,
  slugifyCharityEvent,
  toDbGrowthRoleType,
  toDbGrowthVertical,
  toDbSocialPlatform,
  toDbSocialSourceKind,
  verifyVerbatimQuotes,
} from './pokerLeadEngine.mjs';
import * as pokerLeadEngine from './pokerLeadEngine.mjs';
import {
  issueEventCloneToken,
  issueGrowthUnsubscribeToken,
  issueHostRolloverToken,
  issueOwnerLeadTriageToken,
  issueRollCallRsvpToken,
  verifyEventCloneToken,
  verifyHostRolloverToken,
} from './pokerLeadTokens.server.mjs';
import { sendGrowthCaptureReceipt } from './growthReceiptDelivery.server.mjs';
import { buildClaimInvitationEmail, prepareClaimInvitation, queueClaimInvitations } from './claimInvitations.server.mjs';
import {
  listOutreachSendingDomains,
  outreachSender,
  selectOutreachSendingDomain,
  emailFingerprint,
  ownerApproved,
} from './outreachIdentity.mjs';
import { hasCommanderDemoRequest } from './commanderDemoRequest.mjs';

export {
  BLOCKED_DEPARTMENT_EMAIL_LOCAL_PARTS,
  CLUB_JAQK_VENUE_ID,
  GENERIC_SINGLE_TOKEN_VENUE_WORDS,
  OFFLINE_SMS_KEYWORD_VERTICALS,
  PARKED_OR_SINKHOLE_MX_PATTERNS,
  PHASE24_VENUE_BACKFILL_EXTRACTOR_VERSION,
  SPORTS_MEDIA_AND_GAMBLING_AFFILIATE_DOMAINS,
  US_POKER_METRO_ROTATION_SHARDS,
  backfillUnqueuedPokerVenues,
  buildClubArenaWarmupUrl,
  buildPersonalizedProspectJaqkUrl,
  buildPersonalizedStartAssetPath,
  buildScrapedEmailDomEvidence,
  classifyVenueDirectoryHygiene,
  crawlHarvestedLeadsForDirectContacts,
  crawlUnclaimedPokerVenuesForOutreach,
  decodeCloudflareEmailHex,
  describeExploredCommanderSurfaces,
  detectPeakFloorCrunchSignal,
  discoverDirectWebOrganizerWebsites,
  enrichCharityLeadWithProPublica501c3,
  extractContactsFromOrgHtml,
  fetchPublicOrgWebsiteSafe,
  generateSixCharLiveClockCode,
  getClubJaqkPublicSandboxSnapshot,
  harvestPublicCreatorYoutubeLeads,
  harvestPublicNewsOrganizerLeads,
  hasRecentOrganizationOutreachCooldown,
  isAttributableOutreachEmail,
  isAutonomousScraperCapturedRow,
  isBlockedDepartmentEmailLocalPart,
  isBlockedSportsMediaOrAffiliateDomain,
  isEligibleScrapedOutreachEmail,
  isNewsOrAggregatorUrl,
  isParkedOrSinkholeMxExchange,
  isSafePublicCrawlUrl,
  issueEventCloneToken,
  issueHostRolloverToken,
  listOutreachSendingDomains,
  normalizeCommanderDemoSurfaceToken,
  normalizeOrganizationCooldownKey,
  organizationCooldownKeysMatch,
  parseOfflineToOnlineSmsKeyword,
  resolveCommercialOrCharityVertical,
  resolveMissingPokerVenueWebsites,
  resolveVerticalClubJaqkDemoPath,
  runAutonomousMultiSourceLeadScraper,
  runClubJaqk24x7FloorHeartbeatFromHub,
  selectHourlyMetroQueryShard,
  selectOutreachSendingDomain,
  sendGrowthCaptureReceipt,
  sendTransactionalEmail,
  upsertScrapedLeadAndEnqueueOutreach,
  verifyEmailDomainMxRecords,
  verifyEntityMatchesDiscoveredDomain,
  verifyEventCloneToken,
  verifyHostRolloverToken,
  verifyPreSendOutreachMailbox,
  verifyRecipientDomainMx,
  crawlUpcomingPokerSeriesForOutreach,
  discoverProPublicaCharityPokerOrganizers,
};

const SITE_ORIGIN = 'https://smarter.poker';
const FOOTER_POSTAL_LINE = `Smarter.Poker, ${CANONICAL_POSTAL_ADDRESS}`;
const CHICAGO_TIMEZONE = 'America/Chicago';

export const MICRO_BATCH_LEAD_SCRAPER_DEFAULTS = Object.freeze({
  deadlineMs: 18000,
  missingWebsiteBatchSize: 3,
  venueBatchSize: 6,
  domainSearchBatchSize: 4,
  seriesBatchSize: 4,
  tourRegistryBatchSize: 3,
  socialBatchSize: 6,
  proPublicaBatchSize: 1,
  webDiscoveryBatchSize: 1,
  barNetworkSupplierBatchSize: 1,
  bounceRescueBatchSize: 2,
});

export const runAutonomousLeadScraper = runAutonomousMultiSourceLeadScraper;

export async function runMicroBatchLeadScraper(supabase, options = {}) {
  const runner =
    typeof autonomousLeadScraperMod.runAutonomousLeadScraper === 'function'
      ? autonomousLeadScraperMod.runAutonomousLeadScraper
      : runAutonomousMultiSourceLeadScraper;
  return await runner(supabase, {
    ...MICRO_BATCH_LEAD_SCRAPER_DEFAULTS,
    ...(options && typeof options === 'object' ? options : {}),
  });
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeDashes(raw) {
  return String(raw ?? '').replace(/[\u2013\u2014]/g, '-');
}

function buildPublicUrl(pathname) {
  return new URL(pathname, SITE_ORIGIN).href;
}

export function getChicagoCalendarParts(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CHICAGO_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = String(map.year || d.getUTCFullYear()).padStart(4, '0');
  const month = String(map.month || d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(map.day || d.getUTCDate()).padStart(2, '0');
  const hour = Number(map.hour || 0) % 24;
  const minute = Number(map.minute || 0);
  return {
    year,
    month,
    day,
    hour,
    minute,
    isoDate: `${year}-${month}-${day}`,
  };
}

function addCalendarDaysIso(isoDate, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!m) {
    const fallback = new Date(Date.now() + deltaDays * 24 * 60 * 60 * 1000);
    return fallback.toISOString().slice(0, 10);
  }
  const utcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(deltaDays));
  return new Date(utcMs).toISOString().slice(0, 10);
}

export const OWNER_LEAD_DIGEST_HOURS_CT = Object.freeze([8, 12, 17]);

/**
 * Evaluates whether `refDate` falls inside one of the 3 daily owner Lead Digest
 * push/email windows in `America/Chicago`: 8:00 AM, 12:00 PM (Noon), and 5:00 PM.
 * Scraping & autonomous prospect outreach continue every hour in the background,
 * while owner push/digest notifications consolidate strictly to 8 AM, 12 PM, and 5 PM CT.
 */
export function getScheduledOwnerLeadDigestSlotCt(refDate = new Date()) {
  const ct = getChicagoCalendarParts(refDate);
  const allowed = OWNER_LEAD_DIGEST_HOURS_CT.includes(ct.hour);
  const label =
    ct.hour === 8
      ? '8 AM Morning'
      : ct.hour === 12
        ? '12 PM Midday'
        : ct.hour === 17
          ? '5 PM Evening'
          : null;
  return {
    allowed,
    hour: ct.hour,
    isoDate: ct.isoDate,
    slotKey: allowed ? `${ct.isoDate}-h${String(ct.hour).padStart(2, '0')}` : null,
    label,
  };
}

async function hasOwnerLeadDigestFiredForSlot(supabase, slotKey) {
  if (!slotKey || !supabase || typeof supabase.from !== 'function') return false;
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('id')
      .eq('user_id', OWNER_USER_ID)
      .eq('type', 'system')
      .eq('data->>digestSlotKey', slotKey)
      .limit(1);
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

function isWithinMorningPlaybookWindowCt(refDate) {
  const ct = getChicagoCalendarParts(refDate);
  return ct.hour >= 8 && ct.hour < 20;
}

function isCapturedLeadFilteredFromOwnerAlert(row, ownerContact = null) {
  if (!row || typeof row !== 'object') return true;
  const tc =
    row.tool_config && typeof row.tool_config === 'object' && !Array.isArray(row.tool_config)
      ? row.tool_config
      : {};
  if (tc.isSyntheticProbe === true || row.is_synthetic_probe === true) return true;
  if (isSyntheticGrowthRecord(row)) return true;
  if (row.converted_user_id && String(row.converted_user_id) === String(OWNER_USER_ID)) {
    return true;
  }
  const cleanEmail =
    typeof row.email === 'string' && row.email.trim() ? row.email.trim().toLowerCase() : '';
  if (cleanEmail && ownerContact?.email && cleanEmail === ownerContact.email.toLowerCase()) {
    return true;
  }
  const cleanPhone =
    typeof row.phone_e164 === 'string' && row.phone_e164.trim() ? row.phone_e164.trim() : '';
  if (cleanPhone && ownerContact?.phoneE164 && cleanPhone === ownerContact.phoneE164) {
    return true;
  }
  return isSyntheticOrInternalLeadContact({
    email: cleanEmail,
    displayName: row.display_name,
    organizationName: row.organization_name,
    userId: row.converted_user_id,
    ownerUserId: OWNER_USER_ID,
  });
}

function isSocialLeadFilteredFromOwnerAlert(row) {
  if (!row || typeof row !== 'object') return true;
  if (isSyntheticGrowthRecord(row)) return true;
  return isSyntheticOrInternalLeadContact({
    displayName: row.author_handle,
  });
}

function isSocialLeadEligibleForDigestOrPlaybook(projected, rawRow, nowMs) {
  if (!projected || typeof projected !== 'object') return false;
  if (projected.platform === 'app_store' || projected.platform === 'google_play') return false;
  const status = String(rawRow?.status ?? projected.status ?? 'found').trim().toLowerCase();
  if (['suppressed', 'messaged', 'captured', 'converted', 'archived'].includes(status)) {
    return false;
  }
  const triage = String(projected.triage_status || 'new').trim().toLowerCase();
  if (['suppressed', 'contacted', 'converted'].includes(triage)) return false;
  if (projected.triage_snoozed_until) {
    const snoozeMs = Date.parse(String(projected.triage_snoozed_until));
    if (Number.isFinite(snoozeMs) && snoozeMs > nowMs) return false;
  }
  return true;
}

function isCapturedLeadEligibleForDigestOrPlaybook(projected, rawRow, nowMs) {
  if (!projected || typeof projected !== 'object') return false;
  if (projected.merged_into_lead_id || rawRow?.tool_config?.mergedIntoLeadId) return false;
  if (projected.converted_user_id || rawRow?.converted_user_id) return false;
  const triage = String(projected.triage_status || 'new').trim().toLowerCase();
  if (['suppressed', 'contacted', 'converted'].includes(triage)) return false;
  if (projected.triage_snoozed_until) {
    const snoozeMs = Date.parse(String(projected.triage_snoozed_until));
    if (Number.isFinite(snoozeMs) && snoozeMs > nowMs) return false;
  }
  return true;
}

async function deliverOwnerNotification(supabase, payload, notifyFn = null) {
  try {
    const deliver =
      typeof notifyFn === 'function' ? notifyFn : (await import('../notify.js')).notify;
    if (typeof deliver !== 'function') return { ok: false };
    return await deliver(supabase, payload);
  } catch {
    return { ok: false };
  }
}

export function buildGrowthUnsubscribeUrl(contactKey, fallbackContact = null) {
  const token =
    issueGrowthUnsubscribeToken(contactKey) ||
    (fallbackContact ? issueGrowthUnsubscribeToken(fallbackContact) : null);
  const urlObj = new URL('/api/growth/unsubscribe', SITE_ORIGIN);
  if (token) urlObj.searchParams.set('t', token);
  return urlObj.href;
}

export function buildOwnerTriageActionUrls(leadTable, leadId) {
  const makeUrl = (action) => {
    const token = issueOwnerLeadTriageToken({ leadTable, leadId, action });
    if (!token) return buildPublicUrl('/admin/growth-leads');
    const u = new URL('/api/growth/unsubscribe', SITE_ORIGIN);
    u.searchParams.set('mode', 'owner_triage');
    u.searchParams.set('t', token);
    return u.href;
  };
  return {
    contactedUrl: makeUrl('contacted'),
    vipStarredUrl: makeUrl('vip_starred'),
    snooze7dUrl: makeUrl('snooze_7d'),
    suppressUrl: makeUrl('suppressed'),
  };
}

export async function resolveOwnerAlertContact(supabase) {
  let profileEmail = null;
  let profilePhone = null;
  if (supabase && typeof supabase.from === 'function') {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('email, phone')
        .eq('id', OWNER_USER_ID)
        .maybeSingle();
      if (!error && data) {
        if (typeof data.email === 'string' && data.email.trim()) {
          profileEmail = data.email.trim().toLowerCase();
        }
        if (typeof data.phone === 'string' && data.phone.trim()) {
          profilePhone = normalizePhoneE164(data.phone);
        }
      }
    } catch {
      /* fail-soft profile contact read */
    }
  }
  if (
    (!profileEmail || !profilePhone) &&
    typeof supabase?.auth?.admin?.getUserById === 'function'
  ) {
    try {
      const authRes = await supabase.auth.admin.getUserById(OWNER_USER_ID);
      const authUser = authRes?.data?.user || authRes?.user || null;
      if (!profileEmail && typeof authUser?.email === 'string' && authUser.email.trim()) {
        profileEmail = authUser.email.trim().toLowerCase();
      }
      if (!profilePhone && typeof authUser?.phone === 'string' && authUser.phone.trim()) {
        profilePhone = normalizePhoneE164(authUser.phone);
      }
    } catch {
      /* fail-soft auth user fallback */
    }
  }
  const overrideEmail = String(process.env.OWNER_ALERT_EMAIL || '').trim().toLowerCase();
  const overridePhone = normalizePhoneE164(process.env.OWNER_ALERT_PHONE || '');
  return {
    email: overrideEmail || profileEmail || null,
    phoneE164: overridePhone || profilePhone || null,
  };
}

async function isContactSuppressed(supabase, email, phoneE164) {
  if (!supabase || typeof supabase.from !== 'function') return false;
  const cleanEmail = email ? String(email).trim().toLowerCase() : null;
  const cleanPhone = phoneE164 ? String(phoneE164).trim() : null;
  const values = [cleanEmail, cleanPhone].filter(Boolean);
  if (values.length === 0) return false;
  try {
    const { data, error } = await supabase
      .from('growth_suppressions')
      .select('id')
      // in-list: bounded max 2 contact values (email + E.164 phone)
      .in('normalized_value', values.slice(0, 2))
      .limit(1);
    if (!error && Array.isArray(data) && data.length > 0) {
      return true;
    }
  } catch {
    /* continue to carrier opt-out check */
  }
  if (cleanPhone) {
    try {
      if (typeof supabase.rpc === 'function') {
        const { data: rpcSup, error: rpcErr } = await Promise.resolve(
          supabase.rpc('fn_sms_number_is_suppressed', { p_phone: cleanPhone })
        );
        if (!rpcErr && rpcSup === true) {
          return true;
        }
      }
    } catch {
      /* fallback to table checks in lightweight unit mocks */
    }
    try {
      const { data: subOptOut, error: subErr } = await supabase
        .from('newsletter_subscribers')
        .select('id')
        .eq('email', `sms:${cleanPhone}`.toLowerCase())
        .eq('is_active', false)
        .limit(1);
      if (!subErr && Array.isArray(subOptOut) && subOptOut.length > 0) {
        return true;
      }
    } catch {
      /* fail-soft in lightweight unit mocks */
    }
    try {
      const { data: smsSup, error: smsErr } = await supabase
        .from('sms_delivery_receipts')
        .select('sid')
        .eq('to_number', cleanPhone)
        .eq('error_code', 21610)
        .limit(1);
      if (!smsErr && Array.isArray(smsSup) && smsSup.length > 0) {
        return true;
      }
    } catch {
      /* fail-soft when table absent in lightweight unit mocks */
    }
  }
  return false;
}

async function hasExistingWhaleAlertNotification(supabase, leadId, reason, requestId = null) {
  if (!supabase || typeof supabase.from !== 'function' || !leadId) return false;
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('id')
      .eq('user_id', OWNER_USER_ID)
      .contains('data', {
        kind: 'growth_owner_whale_alert',
        leadId: String(leadId),
        reason: String(reason),
        // The same room may ask for a demo again months later; each ask has its own notice.
        ...(requestId ? { requestId: String(requestId) } : {}),
      })
      .limit(1);
    if (error) return false;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

export async function sendInstantOwnerWhaleAlert(
  supabase,
  leadRow,
  {
    reason = 'new_whale_capture',
    dry = false,
    referenceDate = new Date(),
    notifyFn = null,
    fetchImpl = globalThis.fetch,
    demoRequest = null,
  } = {}
) {
  try {
    if (!supabase || typeof supabase.from !== 'function' || !leadRow?.id) {
      return { ok: false, alerted: false, reason: 'missing_lead_or_client' };
    }

    const lockJsonKey =
      reason === 'hot_return'
        ? 'reengageAlertedAt'
        : demoRequest || reason === 'commander_demo'
          ? 'demoAlertedAt'
          : reason === 'club_jaqk_demo_launched'
            ? 'demoLaunchedAlertedAt'
            : reason === 'vendor_rfp'
              ? 'vendorRfpAlertedAt'
              : 'ownerAlertedAt';

    if (isCapturedLeadFilteredFromOwnerAlert(leadRow, null)) {
      return {
        ok: true,
        alerted: false,
        skippedSyntheticOrInternal: true,
        reason: 'synthetic_or_owner_lead',
        lockKey: lockJsonKey,
      };
    }

    const triageUrls = buildOwnerTriageActionUrls('captured', leadRow.id);
    if (dry) {
      return {
        ok: true,
        dry: true,
        alerted: false,
        reason,
        lockKey: lockJsonKey,
        triageUrls,
      };
    }

    // Check notifications ledger first for duplicate protection
    if (await hasExistingWhaleAlertNotification(supabase, leadRow.id, reason, (demoRequest?.noticeId || demoRequest?.id))) {
      return {
        ok: true,
        alerted: false,
        reason: 'already_alerted_in_notifications',
        lockKey: lockJsonKey,
      };
    }

    // Read current live row + tool_config
    const { data: liveRow, error: readErr } = await supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, expected_players, table_count, dealer_referral_code, converted_user_id, tool_config'
      )
      .eq('id', leadRow.id)
      .maybeSingle();

    if (readErr || !liveRow) {
      return { ok: false, alerted: false, reason: 'lead_not_found' };
    }

    const existingTc =
      liveRow.tool_config && typeof liveRow.tool_config === 'object' && !Array.isArray(liveRow.tool_config)
        ? liveRow.tool_config
        : {};
    if (existingTc[lockJsonKey]) {
      return {
        ok: true,
        alerted: false,
        reason: 'already_alerted_or_locked',
        lockKey: lockJsonKey,
      };
    }

    const ownerContact = await resolveOwnerAlertContact(supabase);
    const mergedPrecheck = {
      ...liveRow,
      ...leadRow,
      tool_config: {
        ...existingTc,
        ...(leadRow.tool_config && typeof leadRow.tool_config === 'object' ? leadRow.tool_config : {}),
      },
    };
    if (isCapturedLeadFilteredFromOwnerAlert(mergedPrecheck, ownerContact)) {
      return {
        ok: true,
        alerted: false,
        skippedSyntheticOrInternal: true,
        reason: 'synthetic_or_owner_lead',
        lockKey: lockJsonKey,
      };
    }

    const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    const nowIso = refDate.toISOString();
    const nextToolConfig = {
      ...mergedPrecheck.tool_config,
      [lockJsonKey]: nowIso,
    };

    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ tool_config: nextToolConfig, updated_at: nowIso })
      .eq('id', liveRow.id)
      .is(`tool_config->>${lockJsonKey}`, null)
      .select('id');

    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) {
      return {
        ok: true,
        alerted: false,
        reason: 'already_alerted_or_locked',
        lockKey: lockJsonKey,
      };
    }

    const hydrated = projectCapturedLeadRow({
      ...liveRow,
      ...leadRow,
      tool_config: nextToolConfig,
    });

    const vertical = hydrated.vertical || 'home_games';
    const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
    const whaleScore = Number(hydrated.whale_score ?? cfg.baseWhaleScore ?? 80);
    const orgOrName = sanitizeDashes(
      hydrated.organization_name || hydrated.matched_venue_name || hydrated.display_name || cfg.label
    ).slice(0, 100);
    const locationText = [hydrated.city, hydrated.state].filter(Boolean).join(', ');
    const reasonBadge =
      reason === 'commander_demo'
        ? 'Commander Demo Request'
        : reason === 'whisper_callback_requested'
          ? 'Commander Callback Request'
        : reason === 'setup_call_booked'
          ? 'Commander Setup Call Request'
        : reason === 'club_jaqk_demo_launched'
          ? 'Club JAQK Live Demo Launched'
          : reason === 'vendor_rfp'
            ? 'Charity Vendor & Dealer RFP Request'
            : reason === 'hot_return'
              ? '24h+ Returning Whale Host'
              : 'High-Value Whale Lead';

    const rfpMatchInfo =
      nextToolConfig?.vendorRfpMatch && typeof nextToolConfig.vendorRfpMatch === 'object'
        ? nextToolConfig.vendorRfpMatch
        : null;
    const rfpMatchedVendorNames = Array.isArray(rfpMatchInfo?.matchedVendorNames)
      ? rfpMatchInfo.matchedVendorNames.filter(Boolean).slice(0, 6)
      : [];
    const rfpMatchedDealerNames = Array.isArray(rfpMatchInfo?.matchedDealerNames)
      ? rfpMatchInfo.matchedDealerNames.filter(Boolean).slice(0, 6)
      : [];
    const rfpSummaryLine = rfpMatchInfo
      ? `RFP Matches: ${Number(rfpMatchInfo.matchedVendorsCount || 0)} Vendor(s), ${Number(
          rfpMatchInfo.matchedDealersCount || 0
        )} Dealer(s)${
          rfpMatchedVendorNames.length || rfpMatchedDealerNames.length
            ? ` (${[...rfpMatchedVendorNames, ...rfpMatchedDealerNames].slice(0, 4).join(', ')})`
            : ''
        }`
      : null;

    // Everything needed to call the room back, in the notice itself.
    const demoLines = demoRequest
      ? [
          ['Name', demoRequest.name],
          ['Phone', demoRequest.phone],
          ['Email', demoRequest.email],
          ['Tables', demoRequest.tables],
          ['Asked From', demoRequest.source],
          ['Message', demoRequest.message],
        ].filter(([, value]) => value)
      : [];

    const bellTitle = `${reasonBadge}: ${orgOrName} (Score ${whaleScore})`.slice(0, 120);
    const bellBody = [
      `Vertical: ${cfg.label}`,
      locationText ? `Location: ${locationText}` : null,
      hydrated.b2b_domain_tier && hydrated.b2b_domain_tier !== 'freemail'
        ? `Domain: ${hydrated.email_domain || hydrated.b2b_domain_tier}`
        : null,
      hydrated.expected_players ? `Players: ${hydrated.expected_players}` : null,
      hydrated.demo_preferred_window ? `Window: ${hydrated.demo_preferred_window}` : null,
      ...demoLines.map(([label, value]) => `${label}: ${value}`),
      rfpSummaryLine,
    ]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 480);

    const leadDeepPath = `/admin/growth-leads?tab=${demoRequest ? 'demos' : 'captured'}&lead=${encodeURIComponent(String(hydrated.id))}`;
    const crmUrl = buildPublicUrl(leadDeepPath);

    const notifyRes = await deliverOwnerNotification(
      supabase,
      {
        userId: OWNER_USER_ID,
        type: 'system',
        title: bellTitle,
        body: bellBody || `Table ${hydrated.table_code || ''} ready in Growth Leads CRM.`,
        url: leadDeepPath,
        tag: `growth-whale-${reason}-${(demoRequest?.noticeId || demoRequest?.id) || hydrated.id}`,
        data: {
          kind: 'growth_owner_whale_alert',
          source: 'growth-whale-alert',
          leadId: String(hydrated.id),
          tableCode: hydrated.table_code || null,
          vertical,
          whaleScore,
          reason: String(reason),
          ...((demoRequest?.noticeId || demoRequest?.id) ? { requestId: String(demoRequest.noticeId || demoRequest.id) } : {}),
        },
      },
      notifyFn
    );

    let emailSent = false;
    let smsSent = false;

    if (
      ownerContact.email &&
      !(await isContactSuppressed(supabase, ownerContact.email, null))
    ) {
      const leadEmail = typeof hydrated.email === 'string' && hydrated.email.trim() ? hydrated.email.trim() : null;
      const leadPhone = typeof hydrated.phone_e164 === 'string' && hydrated.phone_e164.trim() ? hydrated.phone_e164.trim() : null;

      const quickContactHtml = [
        leadPhone
          ? `<a href="sms:${escapeHtml(leadPhone)}" style="display:inline-block;padding:10px 16px;margin:0 8px 8px 0;background:#38bdf8;color:#04131d;font-weight:800;font-size:13px;text-decoration:none;">1-Tap SMS Lead</a>`
          : '',
        leadEmail
          ? `<a href="mailto:${escapeHtml(leadEmail)}?subject=${encodeURIComponent(`Your Smarter.Poker ${cfg.label} Setup`)}" style="display:inline-block;padding:10px 16px;margin:0 8px 8px 0;background:#1d4ed8;color:#f8fafc;font-weight:800;font-size:13px;text-decoration:none;">1-Tap Email Lead</a>`
          : '',
        `<a href="${escapeHtml(crmUrl)}" style="display:inline-block;padding:10px 16px;margin:0 0 8px 0;background:#081121;border:1px solid #38bdf8;color:#f8fafc;font-weight:700;font-size:13px;text-decoration:none;">Open Growth CRM</a>`,
      ]
        .filter(Boolean)
        .join('');

      const subject = sanitizeDashes(
        `[${reasonBadge}] ${orgOrName} (Score ${whaleScore}) - Smarter.Poker`
      );

      const html = [
        '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:620px;margin:0 auto;border:1px solid #1d4ed8;">',
        `<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">${escapeHtml(reasonBadge)}</div>`,
        `<h1 style="font-size:21px;margin:10px 0 8px;color:#f8fafc;">${escapeHtml(orgOrName)} (Whale Score: ${whaleScore}/100)</h1>`,
        '<div style="background:#081121;border:1px solid #1e3a5f;padding:14px 16px;margin:14px 0 18px;font-size:14px;line-height:1.6;color:#cbd5e1;">',
        `<div><strong>Vertical:</strong> ${escapeHtml(cfg.label)} (${escapeHtml(hydrated.role_type || 'organizer')})</div>`,
        hydrated.table_code ? `<div><strong>Table Code:</strong> ${escapeHtml(hydrated.table_code)}</div>` : '',
        leadEmail ? `<div><strong>Email:</strong> ${escapeHtml(leadEmail)} (${escapeHtml(hydrated.b2b_domain_tier || 'freemail')})</div>` : '',
        leadPhone ? `<div><strong>Mobile:</strong> ${escapeHtml(leadPhone)}</div>` : '',
        hydrated.matched_venue_name ? `<div><strong>Matched Venue:</strong> ${escapeHtml(hydrated.matched_venue_name)}</div>` : '',
        locationText ? `<div><strong>Location:</strong> ${escapeHtml(locationText)}</div>` : '',
        hydrated.expected_players ? `<div><strong>Expected Players:</strong> ${escapeHtml(String(hydrated.expected_players))}</div>` : '',
        hydrated.demo_preferred_window ? `<div><strong>Preferred Demo Window:</strong> ${escapeHtml(hydrated.demo_preferred_window)}</div>` : '',
        ...demoLines
          .filter(([label]) => label !== 'Email' && label !== 'Phone')
          .map(([label, value]) => `<div><strong>${label}:</strong> ${escapeHtml(String(value))}</div>`),
        rfpMatchInfo
          ? `<div><strong>RFP Provider Matches:</strong> ${Number(
              rfpMatchInfo.matchedVendorsCount || 0
            )} Vendor(s)${
              rfpMatchedVendorNames.length ? ` [${escapeHtml(rfpMatchedVendorNames.join(', '))}]` : ''
            } | ${Number(rfpMatchInfo.matchedDealersCount || 0)} Dealer(s)${
              rfpMatchedDealerNames.length ? ` [${escapeHtml(rfpMatchedDealerNames.join(', '))}]` : ''
            }</div>`
          : '',
        '</div>',
        `<div style="margin:0 0 18px;">${quickContactHtml}</div>`,
        '<div style="background:#081121;border:1px solid #1e293b;padding:12px 14px;margin:0 0 18px;">',
        '<div style="font-size:12px;font-weight:700;color:#38bdf8;margin-bottom:8px;">1-Tap Mobile Triage Actions</div>',
        `<a href="${escapeHtml(triageUrls.contactedUrl)}" style="color:#5cc8fb;margin-right:12px;font-size:13px;font-weight:700;">Mark Contacted</a>`,
        `<a href="${escapeHtml(triageUrls.vipStarredUrl)}" style="color:#38bdf8;margin-right:12px;font-size:13px;font-weight:700;">Star VIP</a>`,
        `<a href="${escapeHtml(triageUrls.snooze7dUrl)}" style="color:#cbd5e1;margin-right:12px;font-size:13px;">Snooze 7d</a>`,
        `<a href="${escapeHtml(triageUrls.suppressUrl)}" style="color:#f87171;font-size:13px;">Suppress</a>`,
        '</div>',
        '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
        `Owner Growth Whale Alert Notification. <a href="${escapeHtml(crmUrl)}" style="color:#38bdf8;">Manage In Growth Leads CRM</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
        '</p>',
        '</div>',
      ].join('');

      const text = [
        sanitizeDashes(reasonBadge.toUpperCase()),
        `${orgOrName} (Whale Score: ${whaleScore}/100)`,
        `Vertical: ${cfg.label}`,
        hydrated.table_code ? `Table Code: ${hydrated.table_code}` : '',
        leadEmail ? `Email: ${leadEmail}` : '',
        leadPhone ? `Phone: ${leadPhone}` : '',
        locationText ? `Location: ${locationText}` : '',
        hydrated.demo_preferred_window ? `Preferred Demo Window: ${hydrated.demo_preferred_window}` : '',
        ...demoLines
          .filter(([label]) => label !== 'Email' && label !== 'Phone')
          .map(([label, value]) => `${label}: ${sanitizeDashes(value)}`),
        rfpSummaryLine ? sanitizeDashes(rfpSummaryLine) : '',
        '',
        `Open Growth CRM: ${crmUrl}`,
        `Mark Contacted: ${triageUrls.contactedUrl}`,
        `Star VIP: ${triageUrls.vipStarredUrl}`,
        `Snooze 7d: ${triageUrls.snooze7dUrl}`,
        `Suppress: ${triageUrls.suppressUrl}`,
        '',
        `Manage In Growth Leads CRM: ${crmUrl}`,
        FOOTER_POSTAL_LINE,
      ]
        .filter(Boolean)
        .join('\n');

      const mailRes = await sendTransactionalEmail({
        to: ownerContact.email,
        subject,
        html,
        text,
        idempotencyKey: `owner-whale-alert-${reason}-${(demoRequest?.noticeId || demoRequest?.id) || hydrated.id}`,
        fetchImpl,
      });
      emailSent = Boolean(mailRes?.ok);
    }

    const twilioSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
    const twilioToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
    const twilioFrom = String(process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM_NUMBER || '').trim();

    if (
      ownerContact.phoneE164 &&
      twilioSid &&
      twilioToken &&
      twilioFrom &&
      typeof fetchImpl === 'function' &&
      inSendHours(null, refDate) &&
      !(await isContactSuppressed(supabase, null, ownerContact.phoneE164))
    ) {
      const guard = await guardSmsSend(supabase, {
        phone: ownerContact.phoneE164,
        purpose: 'owner-whale-alert',
        callerKey: `owner-whale:${reason}:${(demoRequest?.noticeId || demoRequest?.id) || hydrated.id}`,
      });
      if (guard && guard.ok === true) {
        const contactSnippet = hydrated.phone_e164 || hydrated.email || hydrated.table_code || '';
        const smsBody = sanitizeDashes(
          `Smarter.Poker ${reasonBadge}: ${orgOrName} (Score ${whaleScore}, ${cfg.label}) ${contactSnippet} ${crmUrl} - Reply STOP to opt out`
        ).slice(0, 300);
        const form = new URLSearchParams({
          To: ownerContact.phoneE164,
          From: twilioFrom,
          Body: smsBody,
        });
        const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const smsResp = await fetchImpl(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${basicAuth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
            signal: AbortSignal.timeout(8000),
          }
        ).catch(() => null);
        smsSent = Boolean(smsResp && smsResp.ok);
      }
    }

    return {
      ok: true,
      alerted: true,
      reason,
      lockKey: lockJsonKey,
      bellOk: Boolean(notifyRes?.ok),
      emailSent,
      smsSent,
      triageUrls,
    };
  } catch {
    return { ok: false, alerted: false, reason: 'unexpected_error' };
  }
}

export async function notifyOwnerOnHighValueLead(supabase, leadRow, options = {}) {
  return sendInstantOwnerWhaleAlert(supabase, leadRow, options);
}

const REDDIT_HARVEST_FEEDS = Object.freeze([
  { subreddit: 'poker', query: 'tournament clock', defaultVertical: 'home_games' },
  { subreddit: 'poker', query: 'charity poker fundraiser', defaultVertical: 'charities' },
  { subreddit: 'poker', query: 'bar poker league', defaultVertical: 'bar_leagues' },
  { subreddit: 'poker', query: 'home game blind timer', defaultVertical: 'home_games' },
]);

const APP_STORE_HARVEST_FEEDS = Object.freeze([
  { appId: '1463376042', appName: 'PokerBros', defaultVertical: 'online_players', requireExplicitPokerTerm: false },
  { appId: '1529839330', appName: 'ClubGG', defaultVertical: 'online_players', requireExplicitPokerTerm: false },
  { appId: '592081067', appName: 'Pokerrrr 2', defaultVertical: 'online_players', requireExplicitPokerTerm: false },
  { appId: '1554633611', appName: 'PPPoker', defaultVertical: 'online_players', requireExplicitPokerTerm: false },
  { appId: '438847152', appName: 'PokerAtlas', defaultVertical: 'poker_clubs', requireExplicitPokerTerm: false },
  { appId: '375990038', appName: 'Meetup', defaultVertical: 'home_games', requireExplicitPokerTerm: true },
  { appId: '487922291', appName: 'Eventbrite', defaultVertical: 'charities', requireExplicitPokerTerm: true },
]);

const PUBLIC_POKER_RSS_FEEDS = Object.freeze([
  { feedName: 'PokerNews', url: 'https://www.pokernews.com/rss.php', defaultVertical: 'poker_clubs' },
  { feedName: 'CardPlayer', url: 'https://www.cardplayer.com/poker-news.rss', defaultVertical: 'poker_clubs' },
]);

const HARVEST_RELEVANCE_RE =
  /\b(poker|holdem|hold'em|plo|omaha|event|clock|timer|club|rsvp|waitlist|tournament|fundraiser|charity|bar\s*league|home\s*game|bankroll|odds|equity)\b/i;

const ARCTIC_SHIFT_REDDIT_FALLBACK_URL =
  'https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=poker&query=home+game+OR+poker+club+OR+charity&limit=25&sort=desc';

export async function harvestPublicRedditLeads({
  fetchImpl = globalThis.fetch,
  referenceDate = new Date(),
  venueIndex = null,
  seenKey = null,
} = {}) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();
  const localSeen = seenKey instanceof Set ? seenKey : new Set();
  const leads = [];
  const telemetry = createEmptySourceMetric();
  const redditStartMs = Date.now();
  const redditOauthToken = await exchangeRedditClientCredentialsToken(fetchImpl, 4000);
  const redditHeaders = redditOauthToken ? { Authorization: `Bearer ${redditOauthToken}` } : {};

  const redditPayloads = await Promise.all(
    REDDIT_HARVEST_FEEDS.map(async (feed) => {
      const baseHost = redditOauthToken ? 'https://oauth.reddit.com' : 'https://www.reddit.com';
      const searchPath = redditOauthToken ? 'search' : 'search.json';
      const url = `${baseHost}/r/${encodeURIComponent(feed.subreddit)}/${searchPath}?q=${encodeURIComponent(feed.query)}&restrict_sr=1&sort=new&t=week&limit=8`;
      const meta = await fetchJsonWithMeta(fetchImpl, url, {
        timeoutMs: 4000,
        headers: redditHeaders,
      });
      return { feed, meta };
    })
  );

  let redditAnyOk = false;
  let redditAny403 = false;
  let redditAny429 = false;
  let redditFirstError = null;
  let redditLastStatus = null;
  let usedArcticShiftFallback = false;
  let usedPullPushFallback = false;
  let arcticError = null;
  let pullpushError = null;

  const ingestRedditPostObject = (post, { subreddit = 'poker', defaultVertical = 'home_games', whyFit = 'Hourly Reddit r/poker match', searchQuery = 'reddit:r/poker' } = {}) => {
    if (!post || typeof post !== 'object') return false;
    const author = String(post.author || '').trim();
    if (!author || author === '[deleted]' || author.toLowerCase() === 'automoderator') return false;
    const rawText = [post.title, post.selftext].filter(Boolean).join(' ').trim().slice(0, 4000);
    if (!rawText || isAgilePlanningPokerNoise(rawText) || !HARVEST_RELEVANCE_RE.test(rawText)) return false;
    const cleanPostId = String(post.id || '').trim();
    const rawPermalink =
      typeof post.permalink === 'string' && post.permalink.trim()
        ? post.permalink.startsWith('http')
          ? post.permalink.trim()
          : post.permalink.startsWith('/')
            ? `https://www.reddit.com${post.permalink}`
            : `https://www.reddit.com/${post.permalink}`
        : typeof post.url === 'string' && post.url.includes('reddit.com/r/')
          ? post.url.trim()
          : cleanPostId
            ? `https://www.reddit.com/r/${encodeURIComponent(subreddit)}/comments/${encodeURIComponent(cleanPostId)}/`
            : '';
    const postUrl = sanitizeHttpUrl(rawPermalink, 500);
    if (!postUrl) return false;

    const span = extractFirstRelevantVerbatimSpan(rawText);
    if (!span) return false;
    const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
    if (!quoteCheck.ok) return false;

    const normalizedHandle = normalizeHandle(author);
    const dedupKey = `reddit|${normalizedHandle}|${postUrl}`;
    if (localSeen.has(dedupKey)) return false;
    localSeen.add(dedupKey);

    const vertical = inferHarvestVertical(rawText, defaultVertical);
    const redditPublishedAt = Number.isFinite(Number(post.created_utc))
      ? new Date(Number(post.created_utc) * 1000)
      : null;
    const { whaleScore, leadTier } = scoreSocialLead({
      vertical,
      rawText,
      quoteProblem: quoteCheck.verified.problem,
      publishedAt: redditPublishedAt,
      referenceDate: refDate,
    });
    const { eventMonth, nextAnniversaryRemindAt } = detectEventMonthAndAnniversary(rawText, null, refDate);
    const refCode = generateRefCode();
    const drafted = draftLeadMessages({
      vertical,
      language: 'en',
      quoteProblem: quoteCheck.verified.problem,
      refCode,
    });

    leads.push(
      buildSocialDbInsertRow(
        {
          ref_code: refCode,
          vertical,
          language: 'en',
          platform: 'reddit',
          source_kind: 'post',
          author_handle: author.slice(0, 120),
          normalized_handle: normalizedHandle,
          author_url: sanitizeHttpUrl(`https://www.reddit.com/user/${encodeURIComponent(author)}`, 300),
          post_url: postUrl,
          raw_text: rawText,
          published_at: redditPublishedAt,
          reference_date: refDate,
          quote_problem: quoteCheck.verified.problem,
          quote_wish: [],
          quote_objection: [],
          why_fit: whyFit,
          whale_score: whaleScore,
          lead_tier: leadTier,
          event_month: eventMonth,
          next_anniversary_remind_at: nextAnniversaryRemindAt,
          search_query: searchQuery,
          public_keyword_reply: drafted.publicKeywordReply,
          outreach_message: drafted.outreachMessage,
          prebuilt_asset_path: drafted.prebuilt_asset_path || drafted.prebuiltAssetPath,
        },
        venueIndex
      )
    );
    telemetry.accepted += 1;
    return true;
  };

  for (const { feed, meta } of redditPayloads) {
    if (meta.httpStatus !== null) redditLastStatus = meta.httpStatus;
    if (meta.ok) redditAnyOk = true;
    else if (meta.status === 'blocked_403' || meta.httpStatus === 403) redditAny403 = true;
    else if (meta.httpStatus === 429) redditAny429 = true;
    else if (meta.error && !redditFirstError) redditFirstError = meta.error;

    const children = Array.isArray(meta.json?.data?.children) ? meta.json.data.children : [];
    telemetry.fetched += children.length;

    for (const child of children) {
      ingestRedditPostObject(child?.data, {
        subreddit: feed.subreddit,
        defaultVertical: feed.defaultVertical,
        whyFit: `Hourly Reddit r/${feed.subreddit} match for "${feed.query}"`,
        searchQuery: feed.query,
      });
    }
  }

  // Graceful Reddit RSS fallback when unauthenticated JSON was blocked
  if (!redditAnyOk && !redditOauthToken) {
    const rssFallback = await fetchTextWithMeta(fetchImpl, 'https://www.reddit.com/r/poker/new/.rss', {
      timeoutMs: 4000,
    });
    if (rssFallback.httpStatus === 403) redditAny403 = true;
    if (rssFallback.httpStatus === 429) redditAny429 = true;
    if (rssFallback.ok && rssFallback.text) {
      const rssEntries = parseRssOrAtomItems(rssFallback.text);
      if (rssEntries.length > 0) {
        redditAnyOk = true;
        redditLastStatus = rssFallback.httpStatus || 200;
        telemetry.fetched += rssEntries.length;
        for (const item of rssEntries) {
          const rawText = [item.title, item.description].filter(Boolean).join('. ').trim().slice(0, 4000);
          if (!rawText || isAgilePlanningPokerNoise(rawText) || !HARVEST_RELEVANCE_RE.test(rawText)) continue;
          const postUrl = sanitizeHttpUrl(item.link, 500);
          if (!postUrl) continue;
          const span = extractFirstRelevantVerbatimSpan(rawText);
          if (!span) continue;
          const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
          if (!quoteCheck.ok) continue;
          const author = String(item.author || 'reddit_poker_host').replace(/^\/?u\//i, '').trim().slice(0, 120) || 'reddit_poker_host';
          const normalizedHandle = normalizeHandle(author);
          const dedupKey = `reddit|${normalizedHandle}|${postUrl}`;
          if (localSeen.has(dedupKey)) continue;
          localSeen.add(dedupKey);

          const vertical = inferHarvestVertical(rawText, 'home_games');
          const { whaleScore, leadTier } = scoreSocialLead({
            vertical,
            rawText,
            quoteProblem: quoteCheck.verified.problem,
            publishedAt: item.pubDate || null,
            referenceDate: refDate,
          });
          const refCode = generateRefCode();
          const drafted = draftLeadMessages({
            vertical,
            language: 'en',
            quoteProblem: quoteCheck.verified.problem,
            refCode,
          });
          leads.push(
            buildSocialDbInsertRow(
              {
                ref_code: refCode,
                vertical,
                language: 'en',
                platform: 'reddit',
                source_kind: 'post',
                author_handle: author,
                normalized_handle: normalizedHandle,
                author_url: null,
                post_url: postUrl,
                raw_text: rawText,
                published_at: item.pubDate || null,
                reference_date: refDate,
                quote_problem: quoteCheck.verified.problem,
                quote_wish: [],
                quote_objection: [],
                why_fit: 'Hourly Reddit r/poker RSS match',
                whale_score: whaleScore,
                lead_tier: leadTier,
                search_query: 'reddit_rss:r/poker',
                public_keyword_reply: drafted.publicKeywordReply,
                outreach_message: drafted.outreachMessage,
                prebuilt_asset_path: drafted.prebuiltAssetPath,
              },
              venueIndex
            )
          );
          telemetry.accepted += 1;
        }
      }
    }
  }

  // Cloud Datacenter 403/429 Fallback -> Arctic-Shift public read-only Reddit mirror -> PullPush per-feed mirror (fail-open)
  if (!redditAnyOk && (redditAny403 || redditAny429 || redditLastStatus === 403 || redditLastStatus === 429)) {
    const arcticMeta = await fetchJsonWithMeta(fetchImpl, ARCTIC_SHIFT_REDDIT_FALLBACK_URL, {
      timeoutMs: 3500,
    });
    const rawItems =
      arcticMeta.ok && arcticMeta.json
        ? Array.isArray(arcticMeta.json?.data)
          ? arcticMeta.json.data
          : Array.isArray(arcticMeta.json?.data?.children)
            ? arcticMeta.json.data.children.map((c) => c?.data || c)
            : Array.isArray(arcticMeta.json?.posts)
              ? arcticMeta.json.posts
              : Array.isArray(arcticMeta.json)
                ? arcticMeta.json
                : []
        : [];
    if (arcticMeta.ok && rawItems.length > 0) {
      usedArcticShiftFallback = true;
      redditAnyOk = true;
      redditLastStatus = arcticMeta.httpStatus || 200;
      telemetry.fetched += rawItems.length;
      for (const rawItem of rawItems) {
        const post =
          rawItem?.data && typeof rawItem.data === 'object' && !rawItem.title
            ? rawItem.data
            : rawItem;
        ingestRedditPostObject(post, {
          subreddit: String(post?.subreddit || 'poker'),
          defaultVertical: 'home_games',
          whyFit: 'Arctic-Shift Reddit r/poker mirror match for organizer intent',
          searchQuery: 'arctic_shift:r/poker',
        });
      }
    } else {
      arcticError = !arcticMeta.ok
        ? arcticMeta.error ||
          (arcticMeta.httpStatus ? `arctic_http_${arcticMeta.httpStatus}` : 'arctic_unavailable')
        : 'arctic_empty';

      const pullPushPayloads = await Promise.all(
        REDDIT_HARVEST_FEEDS.map(async (feed) => {
          const ppUrl = `https://api.pullpush.io/reddit/search/submission/?subreddit=${encodeURIComponent(feed.subreddit)}&q=${encodeURIComponent(feed.query)}&size=15&sort=desc&sort_type=created_utc`;
          const ppMeta = await fetchJsonWithMeta(fetchImpl, ppUrl, {
            timeoutMs: 3500,
          });
          return { feed, ppMeta };
        })
      );

      for (const { feed, ppMeta } of pullPushPayloads) {
        if (ppMeta.ok) {
          const ppItems = Array.isArray(ppMeta.json?.data) ? ppMeta.json.data : [];
          if (ppItems.length > 0) {
            usedPullPushFallback = true;
            redditAnyOk = true;
            redditLastStatus = ppMeta.httpStatus || 200;
            telemetry.fetched += ppItems.length;
            for (const rawPost of ppItems) {
              const post =
                rawPost?.data && typeof rawPost.data === 'object' && !rawPost.title
                  ? rawPost.data
                  : rawPost;
              ingestRedditPostObject(post, {
                subreddit: String(post?.subreddit || feed.subreddit || 'poker'),
                defaultVertical: feed.defaultVertical,
                whyFit: `PullPush Reddit r/${feed.subreddit} mirror match for "${feed.query}"`,
                searchQuery: `pullpush:${feed.query}`,
              });
            }
          }
        } else if (!pullpushError) {
          pullpushError =
            ppMeta.error ||
            (ppMeta.httpStatus ? `pullpush_http_${ppMeta.httpStatus}` : 'pullpush_unavailable');
        }
      }
      if (!usedPullPushFallback && !pullpushError) {
        pullpushError = 'pullpush_empty';
      }
    }
  }

  telemetry.durationMs = Date.now() - redditStartMs;
  telemetry.count = telemetry.accepted;
  telemetry.yield = telemetry.accepted;
  telemetry.httpStatus = redditLastStatus;
  telemetry.status = redditAnyOk ? 'ok' : redditAny403 ? 'blocked_403' : 'error';
  telemetry.lastSuccessAt = redditAnyOk ? nowIso : null;
  telemetry.error = redditAnyOk
    ? null
    : redditAny403
      ? 'reddit_datacenter_403'
      : redditFirstError || 'reddit_unavailable';
  telemetry.zeroYieldAnomaly = telemetry.status !== 'ok' || telemetry.fetched === 0;
  if (usedArcticShiftFallback) {
    telemetry.fallbackSource = 'arctic_shift';
  } else if (usedPullPushFallback) {
    telemetry.fallbackSource = 'pullpush';
  }
  if (arcticError) {
    telemetry.arcticError = arcticError;
  }
  if (pullpushError) {
    telemetry.pullpushError = pullpushError;
  }

  return {
    ok: redditAnyOk,
    leads,
    candidates: leads,
    telemetry,
    usedArcticShiftFallback,
    usedPullPushFallback,
  };
}

const EXPLICIT_POKER_TERM_RE =
  /\b(poker|holdem|hold'em|plo|omaha|texas\s*hold|card\s*room|card\s*game|casino\s*night|blind\s*(?:clock|timer|level))\b/i;

const HN_GENUINE_POKER_INTENT_RE =
  /\b(home\s*game|poker\s+night|tournament\s*(?:clock|timer|blind|director|structure|series)|blind\s*(?:timer|clock|level|structure)|poker\s*(?:club|room|league|charity|fundraiser|table|chips|odds|equity|tracker|bankroll|hand|holdem|hold'em|omaha|plo|tournament|app|timer|clock)|texas\s*hold(?:'?em)?|charity\s+poker|bar\s+poker|card\s+room|pokeratlas|pokernow|clubgg|pokerbros|pppoker)\b/i;

const RSS_OPERATOR_RELEVANCE_RE =
  /\b(home\s*game|charity\s*poker|fundraiser|nonprofit|poker\s*(?:club|room|league|series|festival|tour|open|classic|championship)|card\s*room|bar\s*(?:poker|league)|waitlist|tournament\s*(?:series|schedule|director|clock|festival)|regional\s+series)\b/i;

function decodeBasicHtmlEntities(raw) {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 126 ? String.fromCharCode(n) : ' ';
    });
}

export function stripHtmlToPlainText(rawHtml) {
  return cleanXmlOrHtmlToPlainText(rawHtml);
}

function extractAppleWebSerializedReviews(rawHtml) {
  const html = String(rawHtml || '');
  if (!html) return [];
  const scriptMatch =
    /<script\b[^>]*\bid=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!scriptMatch || !scriptMatch[1]) return [];

  let parsedRoot = null;
  try {
    parsedRoot = JSON.parse(scriptMatch[1].trim());
  } catch {
    return [];
  }

  const out = [];
  const seen = new Set();
  const visited = new Set();
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 18 || visited.size > 4000) return;
    if (visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) walk(node[i], depth + 1);
      return;
    }

    const candidate = node.review && typeof node.review === 'object' ? node.review : node;
    const rawRating = candidate.rating ?? candidate?.attributes?.rating;
    const rating = Number(rawRating);
    const rawBody =
      candidate.contents ??
      candidate.content ??
      (typeof candidate.review === 'string' ? candidate.review : undefined) ??
      candidate.body ??
      candidate?.attributes?.review ??
      candidate?.attributes?.contents ??
      '';

    if (
      Number.isFinite(rating) &&
      rating >= 1 &&
      rating <= 5 &&
      typeof rawBody === 'string' &&
      rawBody.trim().length >= 8
    ) {
      const title = cleanXmlOrHtmlToPlainText(
        candidate.title ?? candidate?.attributes?.title ?? ''
      );
      const content = cleanXmlOrHtmlToPlainText(rawBody);
      const author = cleanXmlOrHtmlToPlainText(
        candidate.reviewerName ??
          candidate.userName ??
          candidate.author ??
          candidate?.attributes?.userName ??
          candidate?.attributes?.reviewerName ??
          ''
      );
      const id = String(candidate.id ?? node.id ?? '').trim();
      const date = String(candidate.date ?? candidate?.attributes?.date ?? '').trim() || null;
      const dedupeKey = id || `${author}|${title}|${content.slice(0, 80)}`;
      if (content && !seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        out.push({ id, rating, title, content, author, date });
      }
    }

    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') walk(val, depth + 1);
    }
  };

  walk(parsedRoot, 0);
  return out;
}

function parseRssOrAtomItems(rawXml) {
  const xml = String(rawXml || '');
  if (!xml.trim()) return [];
  const blocks = [];
  const itemRe = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = itemRe.exec(xml)) !== null && blocks.length < 35) {
    blocks.push(match[2]);
  }
  const extractTag = (block, tagNames) => {
    for (const tag of tagNames) {
      const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
      const m = re.exec(block);
      if (m && m[1]) return m[1].trim();
    }
    return '';
  };
  const extractAtomHref = (block) => {
    const m = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i.exec(block);
    return m ? m[1].trim() : '';
  };

  const parsed = [];
  for (const block of blocks) {
    const title = stripHtmlToPlainText(extractTag(block, ['title']));
    const rawLink = decodeBasicHtmlEntities(
      extractTag(block, ['link', 'guid', 'id']) || extractAtomHref(block)
    ).trim();
    const description = stripHtmlToPlainText(
      extractTag(block, ['description', 'summary', 'content:encoded', 'content'])
    );
    const author = stripHtmlToPlainText(
      extractTag(block, ['dc:creator', 'author', 'name'])
    );
    const pubDate = stripHtmlToPlainText(
      extractTag(block, ['pubDate', 'published', 'updated'])
    );
    if (title || description) {
      parsed.push({ title, link: rawLink, description, author, pubDate });
    }
  }
  return parsed;
}

function extractFirstRelevantVerbatimSpan(rawText) {
  const clean = String(rawText || '').trim();
  if (!clean) return null;
  const sentences = clean
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
  const hit = sentences.find((s) => HARVEST_RELEVANCE_RE.test(s)) || sentences[0] || clean;
  if (hit.length <= 140) return hit;
  const cut = hit.slice(0, 140);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim();
}

function inferHarvestVertical(rawText, fallback = 'home_games') {
  return inferOrganizerHarvestVertical(rawText, fallback);
}

async function fetchJsonWithMeta(fetchImpl, url, { timeoutMs = 4000, headers = {} } = {}) {
  const t0 = Date.now();
  if (typeof fetchImpl !== 'function') {
    return { ok: false, httpStatus: null, status: 'error', error: 'fetch_unavailable', json: null, durationMs: 0 };
  }
  try {
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SmarterPokerGrowthHarvester/2.0 (+https://smarter.poker)',
        ...headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const durationMs = Date.now() - t0;
    if (!resp) {
      return { ok: false, httpStatus: null, status: 'error', error: 'empty_response', json: null, durationMs };
    }
    const httpStatus = Number(resp.status) || (resp.ok ? 200 : 500);
    if (!resp.ok) {
      return {
        ok: false,
        httpStatus,
        status: httpStatus === 403 ? 'blocked_403' : 'error',
        error: `http_${httpStatus}`,
        json: null,
        durationMs,
      };
    }
    const json = typeof resp.json === 'function' ? await resp.json() : null;
    return { ok: true, httpStatus, status: 'ok', error: null, json, durationMs };
  } catch (err) {
    return {
      ok: false,
      httpStatus: null,
      status: 'error',
      error: String(err?.message || 'fetch_failed').slice(0, 160),
      json: null,
      durationMs: Date.now() - t0,
    };
  }
}

async function fetchTextWithMeta(fetchImpl, url, { timeoutMs = 4000, headers = {} } = {}) {
  const t0 = Date.now();
  if (typeof fetchImpl !== 'function') {
    return { ok: false, httpStatus: null, status: 'error', error: 'fetch_unavailable', text: '', durationMs: 0 };
  }
  try {
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
        'User-Agent': 'SmarterPokerGrowthHarvester/2.0 (+https://smarter.poker)',
        ...headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const durationMs = Date.now() - t0;
    if (!resp) {
      return { ok: false, httpStatus: null, status: 'error', error: 'empty_response', text: '', durationMs };
    }
    const httpStatus = Number(resp.status) || (resp.ok ? 200 : 500);
    if (!resp.ok) {
      return {
        ok: false,
        httpStatus,
        status: httpStatus === 403 ? 'blocked_403' : 'error',
        error: `http_${httpStatus}`,
        text: '',
        durationMs,
      };
    }
    const text = typeof resp.text === 'function' ? await resp.text() : '';
    return { ok: true, httpStatus, status: 'ok', error: null, text: String(text || ''), durationMs };
  } catch (err) {
    return {
      ok: false,
      httpStatus: null,
      status: 'error',
      error: String(err?.message || 'fetch_failed').slice(0, 160),
      text: '',
      durationMs: Date.now() - t0,
    };
  }
}

async function exchangeRedditClientCredentialsToken(fetchImpl, timeoutMs = 4000) {
  const clientId = String(process.env.REDDIT_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.REDDIT_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret || typeof fetchImpl !== 'function') return null;
  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const resp = await fetchImpl('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'SmarterPokerGrowthHarvester/2.0 (+https://smarter.poker)',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp || !resp.ok || typeof resp.json !== 'function') return null;
    const json = await resp.json();
    return typeof json?.access_token === 'string' && json.access_token.trim()
      ? json.access_token.trim()
      : null;
  } catch {
    return null;
  }
}

function buildSocialDbInsertRow(logicalDraft, venueIndex = null) {
  const dbVertical = toDbGrowthVertical(logicalDraft.vertical);
  const dbPlatform = toDbSocialPlatform(logicalDraft.platform);
  const dbSourceKind = toDbSocialSourceKind(logicalDraft.source_kind);
  const geo = extractGeoFromPokerText(logicalDraft.raw_text || '', venueIndex);
  const city = logicalDraft.city || geo.city || null;
  const state = logicalDraft.state || geo.state || null;
  const matchedVenueSlug =
    logicalDraft.matched_venue_slug || geo.matched_venue_slug || null;
  const matchedVenueName =
    logicalDraft.matched_venue_name || geo.matched_venue_name || null;

  const refreshedDrafts =
    city || matchedVenueSlug
      ? draftLeadMessages({
          vertical: dbVertical,
          language: logicalDraft.language || 'en',
          quoteProblem: logicalDraft.quote_problem || [],
          quoteWish: logicalDraft.quote_wish || [],
          city: city || '',
          matchedVenueName: matchedVenueName || '',
          matchedVenueSlug: matchedVenueSlug || '',
          refCode: logicalDraft.ref_code,
        })
      : null;

  const personalizedAssetPath = buildPersonalizedStartAssetPath({
    vertical: dbVertical,
    organizationName: logicalDraft.organization_name || null,
    authorHandle: logicalDraft.author_handle,
    rawText: logicalDraft.raw_text || '',
    city: city || '',
    state: state || '',
    matchedVenueSlug: matchedVenueSlug || '',
    language: logicalDraft.language || 'en',
    refCode: logicalDraft.ref_code,
  });
  const prebuiltAssetPath =
    personalizedAssetPath ||
    refreshedDrafts?.prebuiltAssetPath ||
    logicalDraft.prebuilt_asset_path;
  const publicKeywordReply =
    refreshedDrafts?.publicKeywordReply || logicalDraft.public_keyword_reply;
  const outreachMessage = draftedOrFallback(
    refreshedDrafts?.outreachMessage || logicalDraft.outreach_message
  );
  const whaleScore =
    matchedVenueSlug && !logicalDraft.matched_venue_slug
      ? Math.min(100, Number(logicalDraft.whale_score || 60) + 4)
      : logicalDraft.whale_score;

  const enrichedDraftForDisclosure = {
    ...logicalDraft,
    city,
    state,
    matched_venue_slug: matchedVenueSlug,
    matched_venue_name: matchedVenueName,
    prebuilt_asset_path: prebuiltAssetPath,
  };
  const approvalDraft = buildGovernanceSafeSocialDraft(enrichedDraftForDisclosure);
  const urgency = detectSocialLeadUrgency({
    text: logicalDraft.raw_text || '',
    publishedAt: logicalDraft.published_at || null,
    referenceDate: logicalDraft.reference_date || null,
  });
  const noteParts = [];
  if (urgency.adminTag) noteParts.push(urgency.adminTag);
  if (typeof logicalDraft.note === 'string' && logicalDraft.note.trim()) {
    noteParts.push(logicalDraft.note.trim());
  }
  const adminNotes = serializeSocialLeadMeta('', {
    note: noteParts.join(' '),
    originalPlatform: logicalDraft.platform !== dbPlatform ? logicalDraft.platform : null,
    verticalSubtype: logicalDraft.vertical !== dbVertical ? logicalDraft.vertical : null,
    urgencyTier: urgency.urgencyTier !== 'standard' ? urgency.urgencyTier : null,
    approvalDraftText: approvalDraft,
  });
  return {
    ref_code: logicalDraft.ref_code,
    vertical: dbVertical,
    language: logicalDraft.language || 'en',
    platform: dbPlatform,
    source_kind: dbSourceKind,
    author_handle: logicalDraft.author_handle,
    normalized_handle: logicalDraft.normalized_handle,
    author_url: logicalDraft.author_url,
    post_url: logicalDraft.post_url,
    raw_text: logicalDraft.raw_text,
    quote_problem: logicalDraft.quote_problem,
    quote_wish: logicalDraft.quote_wish,
    quote_objection: logicalDraft.quote_objection,
    why_fit: logicalDraft.why_fit,
    whale_score: whaleScore,
    lead_tier: logicalDraft.lead_tier,
    urgency_tier: urgency.urgencyTier,
    city,
    state,
    matched_venue_slug: matchedVenueSlug,
    matched_venue_name: matchedVenueName,
    event_month: logicalDraft.event_month ?? null,
    next_anniversary_remind_at: logicalDraft.next_anniversary_remind_at ?? null,
    search_query: logicalDraft.search_query,
    public_keyword_reply: publicKeywordReply,
    outreach_message: outreachMessage,
    prebuilt_asset_path: prebuiltAssetPath,
    nonprofit_ein: logicalDraft.nonprofit_ein || null,
    nonprofit_revenue_dollars:
      logicalDraft.nonprofit_revenue_dollars != null
        ? logicalDraft.nonprofit_revenue_dollars
        : null,
    admin_notes: adminNotes,
  };
}

function draftedOrFallback(val) {
  return typeof val === 'string' ? val : '';
}

function createEmptySourceMetric() {
  return {
    fetched: 0,
    accepted: 0,
    count: 0,
    yield: 0,
    httpStatus: null,
    status: 'ok',
    error: null,
    durationMs: 0,
    zeroYieldAnomaly: false,
    lastSuccessAt: null,
  };
}

function computeHarvesterZeroYieldCanary(sourceTelemetry) {
  return [
    'app_store',
    'stackexchange',
    'hackernews',
    'rss_feed',
    'google_news',
    'bing_news',
    'youtube_creators',
  ].every((k) => Number(sourceTelemetry?.[k]?.fetched || 0) === 0);
}

async function persistHarvesterCronTelemetry(
  supabase,
  {
    sourceTelemetry,
    harvestedCount,
    freshCandidatesCount = 0,
    upsertedCount,
    upsertError = null,
    metroShardIndex = null,
    durationMs,
    recordedAt,
  }
) {
  if (!supabase || typeof supabase.from !== 'function') return;
  try {
    const safeDurationMs = Math.max(0, Math.round(Number(durationMs) || 0));
    const zeroYieldCanary = computeHarvesterZeroYieldCanary(sourceTelemetry);
    const cleanUpsertError = upsertError ? String(upsertError).slice(0, 400) : null;
    const q = supabase.from('cron_health_log');
    if (!q || typeof q.upsert !== 'function') return;
    const ups = q.upsert(
      {
        cron_name: 'growth-lead-harvester',
        last_run_at: recordedAt,
        last_status: cleanUpsertError && upsertedCount === 0 ? 'error' : 'success',
        last_duration_ms: safeDurationMs,
        error_message: cleanUpsertError,
        metadata: {
          sourceTelemetry,
          harvestedCount,
          freshCandidatesCount,
          upsertedCount,
          upsertError: cleanUpsertError,
          metroShardIndex,
          durationMs: safeDurationMs,
          zeroYieldCanary,
          recordedAt,
        },
      },
      { onConflict: 'cron_name' }
    );
    const op = ups && typeof ups.select === 'function' ? ups.select('cron_name') : ups;
    await Promise.resolve(op).catch(() => null);
  } catch {
    /* fail-open telemetry write */
  }
}

export async function runHourlyPublicLeadHarvesterAndDigest(
  supabase,
  options = {}
) {
  const {
    dry = false,
    dryRun = false,
    force = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
  } = options || {};
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'Database Service Unavailable' };
  }

  const isDry = Boolean(dry || dryRun);
  const runStartedMs = Date.now();
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();
  const candidates = [];
  const seenKey = new Set();

  // 0) Single lightweight poker_venues directory query for local geo/venue enrichment
  let venueIndex = [];
  try {
    const { data: vRows, error: vErr } = await supabase
      .from('poker_venues')
      .select('name, slug, city, state')
      .eq('is_active', true)
      .limit(600);
    if (!vErr && Array.isArray(vRows)) {
      venueIndex = vRows;
    }
  } catch {
    venueIndex = [];
  }

  const sourceTelemetry = {
    app_store: createEmptySourceMetric(),
    stackexchange: createEmptySourceMetric(),
    hackernews: createEmptySourceMetric(),
    rss_feed: createEmptySourceMetric(),
    reddit: createEmptySourceMetric(),
    google_news: createEmptySourceMetric(),
    bing_news: createEmptySourceMetric(),
    youtube_creators: createEmptySourceMetric(),
  };

  // 1) Reddit OAuth + graceful public JSON / RSS / Arctic-Shift 403/429 mirror fallback
  const redditHarvest = await harvestPublicRedditLeads({
    fetchImpl,
    referenceDate: refDate,
    venueIndex,
    seenKey,
  });
  candidates.push(...redditHarvest.leads);
  sourceTelemetry.reddit = redditHarvest.telemetry;

  // 2) Parallel Cloud-Safe Harvesters: App Store (with apps.apple.com serialized-server-data fallback) + Poker.StackExchange + Hacker News Algolia + Public Poker RSS + Paced News/Creator Feeds
  const [
    appStoreSection,
    stackExchangeSection,
    hackerNewsSection,
    rssSection,
    pacedNewsAndCreatorSection,
  ] = await Promise.all([
    // 2A: App Store Customer Reviews (iTunes RSS JSON -> apps.apple.com serialized-server-data fallback)
    (async () => {
      const t0 = Date.now();
      const payloads = await Promise.all(
        APP_STORE_HARVEST_FEEDS.map(async (feed) => {
          const url = `https://itunes.apple.com/us/rss/customerreviews/id=${encodeURIComponent(feed.appId)}/sortBy=mostRecent/json`;
          const meta = await fetchJsonWithMeta(fetchImpl, url, { timeoutMs: 4000 });
          const rawEntries = meta.json?.feed?.entry;
          const entries = Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [];
          const hasReviewEntries = entries.some(
            (e) => e && typeof e === 'object' && e['im:rating']?.label !== undefined
          );
          if (hasReviewEntries) {
            return { feed, meta, webFallbackMeta: null, webReviews: [] };
          }
          const webUrl = `https://apps.apple.com/us/app/id${encodeURIComponent(feed.appId)}?see-all=reviews`;
          const webFallbackMeta = await fetchTextWithMeta(fetchImpl, webUrl, {
            timeoutMs: 4000,
            headers: { Accept: 'text/html,application/xhtml+xml,*/*' },
          });
          const webReviews =
            webFallbackMeta.ok && webFallbackMeta.text
              ? extractAppleWebSerializedReviews(webFallbackMeta.text)
              : [];
          return { feed, meta, webFallbackMeta, webReviews };
        })
      );
      return { payloads, durationMs: Date.now() - t0 };
    })(),
    // 2B: Poker.StackExchange API (tagged=home-game + recent general questions merged)
    (async () => {
      const t0 = Date.now();
      const [taggedHomeGameMeta, generalMeta] = await Promise.all([
        fetchJsonWithMeta(
          fetchImpl,
          'https://api.stackexchange.com/2.3/questions?order=desc&sort=creation&tagged=home-game&site=poker&pagesize=25&filter=withbody',
          { timeoutMs: 4000 }
        ),
        fetchJsonWithMeta(
          fetchImpl,
          'https://api.stackexchange.com/2.3/questions?order=desc&sort=creation&site=poker&pagesize=25&filter=withbody',
          { timeoutMs: 4000 }
        ),
      ]);
      const mergedById = new Map();
      for (const src of [taggedHomeGameMeta, generalMeta]) {
        const items = Array.isArray(src?.json?.items) ? src.json.items : [];
        for (const item of items) {
          const qid = item?.question_id;
          if (qid != null && !mergedById.has(qid)) {
            mergedById.set(qid, item);
          }
        }
      }
      const anyOk = Boolean(taggedHomeGameMeta.ok || generalMeta.ok);
      const primary = taggedHomeGameMeta.ok ? taggedHomeGameMeta : generalMeta;
      return {
        ok: anyOk,
        status: anyOk ? 'ok' : primary.status,
        httpStatus: primary.httpStatus,
        error: anyOk ? null : primary.error,
        durationMs: Date.now() - t0,
        json: { items: [...mergedById.values()] },
      };
    })(),
    // 2C: Hacker News Algolia API (strict typoTolerance=false so "power" stories never match "poker")
    fetchJsonWithMeta(
      fetchImpl,
      'https://hn.algolia.com/api/v1/search_by_date?query=poker&tags=(story,ask_hn)&hitsPerPage=30&typoTolerance=false',
      { timeoutMs: 4000 }
    ),
    // 2D: Curated Public Poker RSS/Atom Feeds
    (async () => {
      const t0 = Date.now();
      const payloads = await Promise.all(
        PUBLIC_POKER_RSS_FEEDS.map(async (feed) => {
          const meta = await fetchTextWithMeta(fetchImpl, feed.url, { timeoutMs: 4000 });
          return { feed, meta };
        })
      );
      return { payloads, durationMs: Date.now() - t0 };
    })(),
    // 2E -> 2F: Run Creator YouTube/News feeds AFTER News Organizer feeds (including 8-hour 64-metro & state registry shard) so news.google.com is never burst-hit
    (async () => {
      const metroShard = selectHourlyMetroQueryShard(refDate);
      const rotatingQueries = [
        ...NEWS_ORGANIZER_HARVEST_QUERIES,
        ...metroShard.cronQueries,
      ];
      const news = await harvestPublicNewsOrganizerLeads({
        fetchImpl,
        timeoutMs: 4000,
        referenceDate: refDate,
        venueIndex,
        queries: rotatingQueries,
      }).catch(() => ({ ok: false, leads: [], telemetry: {} }));
      if (fetchImpl === globalThis.fetch) {
        await new Promise((resolve) => setTimeout(resolve, 280));
      }
      const creators = await harvestPublicCreatorYoutubeLeads({
        fetchImpl,
        timeoutMs: 4000,
        referenceDate: refDate,
        venueIndex,
      }).catch(() => ({ ok: false, leads: [], telemetry: null }));
      return { news, creators, metroShard };
    })(),
  ]);

  const newsOrganizersSection = pacedNewsAndCreatorSection.news;
  const creatorYoutubeSection = pacedNewsAndCreatorSection.creators;

  // Process 2A: App Store
  let appAnyOk = false;
  let appAny403 = false;
  let appFirstErr = null;
  let appHttpStatus = null;
  for (const { feed, meta, webFallbackMeta, webReviews } of appStoreSection.payloads) {
    if (meta.ok) {
      appAnyOk = true;
      appHttpStatus = meta.httpStatus || 200;
    } else if (webFallbackMeta?.ok) {
      appAnyOk = true;
      appHttpStatus = webFallbackMeta.httpStatus || 200;
    } else {
      if (meta.httpStatus !== null) appHttpStatus = meta.httpStatus;
      if (meta.status === 'blocked_403' || webFallbackMeta?.status === 'blocked_403') appAny403 = true;
      else if ((meta.error || webFallbackMeta?.error) && !appFirstErr) {
        appFirstErr = meta.error || webFallbackMeta?.error;
      }
    }

    const rawEntries = meta.json?.feed?.entry;
    const entries = (Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : []).filter(
      (e) => e && typeof e === 'object' && e['im:rating']?.label !== undefined
    );

    const normalizedReviews =
      entries.length > 0
        ? entries.map((entry) => ({
            rating: Number(entry?.['im:rating']?.label),
            title: cleanXmlOrHtmlToPlainText(entry?.title?.label || ''),
            content: cleanXmlOrHtmlToPlainText(entry?.content?.label || ''),
            author: cleanXmlOrHtmlToPlainText(entry?.author?.name?.label || ''),
            id: String(entry?.id?.label || '').trim(),
            date: entry?.updated?.label || null,
          }))
        : Array.isArray(webReviews)
          ? webReviews
          : [];

    sourceTelemetry.app_store.fetched += normalizedReviews.length;

    for (const rev of normalizedReviews) {
      const rating = Number(rev.rating);
      if (!Number.isFinite(rating) || rating > 2) continue;
      const rawText = [rev.title, rev.content].filter(Boolean).join('. ').trim().slice(0, 4000);
      if (!rawText || isAgilePlanningPokerNoise(rawText) || !HARVEST_RELEVANCE_RE.test(rawText)) continue;
      if (feed.requireExplicitPokerTerm && !EXPLICIT_POKER_TERM_RE.test(rawText)) continue;

      const author = String(rev.author || `${feed.appName}_reviewer`).trim().slice(0, 120);
      const reviewId = String(rev.id || '').trim();
      const rawUri = `https://apps.apple.com/us/app/id${feed.appId}?see-all=reviews${reviewId ? `#review-${encodeURIComponent(reviewId.slice(-24))}` : ''}`;
      const postUrl = sanitizeHttpUrl(rawUri, 500);
      if (!postUrl) continue;

      const span = extractFirstRelevantVerbatimSpan(rawText);
      if (!span) continue;
      const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
      if (!quoteCheck.ok) continue;

      const normalizedHandle = normalizeHandle(author);
      const dedupKey = `app_store|${normalizedHandle}|${postUrl}`;
      if (seenKey.has(dedupKey)) continue;
      seenKey.add(dedupKey);

      const vertical = inferHarvestVertical(rawText, feed.defaultVertical);
      if (vertical === 'home_games' && !runsAGame(rawText)) continue;
      const reviewPublishedAt = rev.date || null;
      const { whaleScore, leadTier } = scoreSocialLead({
        vertical,
        rawText: `${feed.appName} ${rawText}`,
        quoteProblem: quoteCheck.verified.problem,
        publishedAt: reviewPublishedAt,
        referenceDate: refDate,
      });
      const refCode = generateRefCode();
      const drafted = draftLeadMessages({
        vertical,
        language: 'en',
        quoteProblem: quoteCheck.verified.problem,
        refCode,
      });

      candidates.push(
        buildSocialDbInsertRow(
          {
            ref_code: refCode,
            vertical,
            language: 'en',
            platform: 'app_store',
            source_kind: 'review',
            author_handle: author,
            normalized_handle: normalizedHandle,
            author_url: null,
            post_url: postUrl,
            raw_text: rawText,
            published_at: reviewPublishedAt,
            reference_date: refDate,
            quote_problem: quoteCheck.verified.problem,
            quote_wish: [],
            quote_objection: [],
            why_fit: `${feed.appName} ${rating}-star review expressing poker/event workflow friction`,
            whale_score: whaleScore,
            lead_tier: leadTier,
            search_query: `app_store:${feed.appName}`,
            public_keyword_reply: drafted.publicKeywordReply,
            outreach_message: drafted.outreachMessage,
            prebuilt_asset_path: drafted.prebuiltAssetPath,
          },
          venueIndex
        )
      );
      sourceTelemetry.app_store.accepted += 1;
    }
  }
  sourceTelemetry.app_store.durationMs = appStoreSection.durationMs;
  sourceTelemetry.app_store.count = sourceTelemetry.app_store.accepted;
  sourceTelemetry.app_store.yield = sourceTelemetry.app_store.accepted;
  sourceTelemetry.app_store.httpStatus = appHttpStatus;
  sourceTelemetry.app_store.status = appAnyOk ? 'ok' : appAny403 ? 'blocked_403' : 'error';
  sourceTelemetry.app_store.lastSuccessAt = appAnyOk ? nowIso : null;
  sourceTelemetry.app_store.error = appAnyOk ? null : appFirstErr;
  sourceTelemetry.app_store.zeroYieldAnomaly =
    sourceTelemetry.app_store.status !== 'ok' || sourceTelemetry.app_store.fetched === 0;

  // Process 2B: Poker.StackExchange (`platform: 'stackexchange'`, `source_kind: 'qa_question'`)
  const seItems = Array.isArray(stackExchangeSection.json?.items)
    ? stackExchangeSection.json.items
    : [];
  sourceTelemetry.stackexchange.fetched = seItems.length;
  sourceTelemetry.stackexchange.httpStatus = stackExchangeSection.httpStatus;
  sourceTelemetry.stackexchange.status = stackExchangeSection.status;
  sourceTelemetry.stackexchange.error = stackExchangeSection.error;
  sourceTelemetry.stackexchange.durationMs = stackExchangeSection.durationMs;

  for (const item of seItems) {
    if (!item || typeof item !== 'object') continue;
    const questionId = Number(item.question_id);
    if (!Number.isFinite(questionId) || questionId <= 0) continue;
    const cleanTitle = stripHtmlToPlainText(item.title || '');
    const cleanBody = stripHtmlToPlainText(item.body || '');
    const rawText = [cleanTitle, cleanBody].filter(Boolean).join('. ').trim().slice(0, 4000);
    if (!rawText || isAgilePlanningPokerNoise(rawText) || !HARVEST_RELEVANCE_RE.test(rawText)) continue;

    const postUrl = sanitizeHttpUrl(`https://poker.stackexchange.com/questions/${questionId}`, 500);
    if (!postUrl) continue;

    const span = extractFirstRelevantVerbatimSpan(rawText);
    if (!span) continue;
    const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
    if (!quoteCheck.ok) continue;

    const author = String(item?.owner?.display_name || `poker_se_${questionId}`).trim().slice(0, 120);
    const normalizedHandle = normalizeHandle(author);
    const dedupKey = `stackexchange|${normalizedHandle}|${postUrl}`;
    if (seenKey.has(dedupKey)) continue;
    seenKey.add(dedupKey);

    // Most questions there are about rules and odds. Only a host's own is a lead.
    if (!runsAGame(rawText)) continue;
    const vertical = inferHarvestVertical(rawText, 'home_games');
    const sePublishedAt = Number.isFinite(Number(item.creation_date))
      ? new Date(Number(item.creation_date) * 1000)
      : null;
    const { whaleScore, leadTier } = scoreSocialLead({
      vertical,
      rawText,
      quoteProblem: quoteCheck.verified.problem,
      publishedAt: sePublishedAt,
      referenceDate: refDate,
    });
    const { eventMonth, nextAnniversaryRemindAt } = detectEventMonthAndAnniversary(rawText, null, refDate);
    const refCode = generateRefCode();
    const drafted = draftLeadMessages({
      vertical,
      language: 'en',
      quoteProblem: quoteCheck.verified.problem,
      refCode,
    });

    candidates.push(
      buildSocialDbInsertRow(
        {
          ref_code: refCode,
          vertical,
          language: 'en',
          platform: 'stackexchange',
          source_kind: 'qa_question',
          author_handle: author,
          normalized_handle: normalizedHandle,
          author_url: item?.owner?.link ? sanitizeHttpUrl(item.owner.link, 300) : null,
          post_url: postUrl,
          raw_text: rawText,
          published_at: sePublishedAt,
          reference_date: refDate,
          quote_problem: quoteCheck.verified.problem,
          quote_wish: [],
          quote_objection: [],
          why_fit: 'Poker.StackExchange live question matching poker host/player workflow',
          whale_score: whaleScore,
          lead_tier: leadTier,
          event_month: eventMonth,
          next_anniversary_remind_at: nextAnniversaryRemindAt,
          search_query: 'stackexchange:site=poker',
          public_keyword_reply: drafted.publicKeywordReply,
          outreach_message: drafted.outreachMessage,
          prebuilt_asset_path: drafted.prebuiltAssetPath,
        },
        venueIndex
      )
    );
    sourceTelemetry.stackexchange.accepted += 1;
  }
  sourceTelemetry.stackexchange.count = sourceTelemetry.stackexchange.accepted;
  sourceTelemetry.stackexchange.yield = sourceTelemetry.stackexchange.accepted;
  sourceTelemetry.stackexchange.lastSuccessAt =
    sourceTelemetry.stackexchange.status === 'ok' ? nowIso : null;
  sourceTelemetry.stackexchange.zeroYieldAnomaly =
    sourceTelemetry.stackexchange.status !== 'ok' || sourceTelemetry.stackexchange.fetched === 0;

  // Process 2C: Hacker News Algolia (`platform: 'hackernews'`, `source_kind: 'post'`)
  const hnHits = Array.isArray(hackerNewsSection.json?.hits) ? hackerNewsSection.json.hits : [];
  sourceTelemetry.hackernews.fetched = hnHits.length;
  sourceTelemetry.hackernews.httpStatus = hackerNewsSection.httpStatus;
  sourceTelemetry.hackernews.status = hackerNewsSection.status;
  sourceTelemetry.hackernews.error = hackerNewsSection.error;
  sourceTelemetry.hackernews.durationMs = hackerNewsSection.durationMs;

  for (const hit of hnHits) {
    if (!hit || typeof hit !== 'object') continue;
    const objectId = String(hit.objectID || '').trim();
    if (!objectId || !/^[a-zA-Z0-9_-]+$/.test(objectId)) continue;
    const cleanTitle = stripHtmlToPlainText(hit.title || '');
    const cleanStory = stripHtmlToPlainText(hit.story_text || hit.comment_text || '');
    const rawText = [cleanTitle, cleanStory].filter(Boolean).join('. ').trim().slice(0, 4000);
    const combinedSignal = `${rawText} ${String(hit.url || '')}`;

    // Strictly reject Agile "planning poker" / Scrum / Jira / Sprint Planning / Story Points noise
    if (
      !rawText ||
      AGILE_PLANNING_POKER_NOISE_RE.test(combinedSignal) ||
      !HN_GENUINE_POKER_INTENT_RE.test(rawText)
    ) {
      continue;
    }

    const postUrl = sanitizeHttpUrl(`https://news.ycombinator.com/item?id=${encodeURIComponent(objectId)}`, 500);
    if (!postUrl) continue;

    const span = extractFirstRelevantVerbatimSpan(rawText);
    if (!span) continue;
    const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
    if (!quoteCheck.ok) continue;

    const author = String(hit.author || `hn_${objectId}`).trim().slice(0, 120);
    const normalizedHandle = normalizeHandle(author);
    const dedupKey = `hackernews|${normalizedHandle}|${postUrl}`;
    if (seenKey.has(dedupKey)) continue;
    seenKey.add(dedupKey);

    const vertical = inferHarvestVertical(rawText, 'online_players');
    const hnPublishedAt =
      hit.created_at ||
      (Number.isFinite(Number(hit.created_at_i)) ? new Date(Number(hit.created_at_i) * 1000) : null);
    const { whaleScore, leadTier } = scoreSocialLead({
      vertical,
      rawText,
      quoteProblem: quoteCheck.verified.problem,
      publishedAt: hnPublishedAt,
      referenceDate: refDate,
    });
    const { eventMonth, nextAnniversaryRemindAt } = detectEventMonthAndAnniversary(rawText, null, refDate);
    const refCode = generateRefCode();
    const drafted = draftLeadMessages({
      vertical,
      language: 'en',
      quoteProblem: quoteCheck.verified.problem,
      refCode,
    });

    candidates.push(
      buildSocialDbInsertRow(
        {
          ref_code: refCode,
          vertical,
          language: 'en',
          platform: 'hackernews',
          source_kind: 'post',
          author_handle: author,
          normalized_handle: normalizedHandle,
          author_url: sanitizeHttpUrl(`https://news.ycombinator.com/user?id=${encodeURIComponent(author)}`, 300),
          post_url: postUrl,
          raw_text: rawText,
          published_at: hnPublishedAt,
          reference_date: refDate,
          quote_problem: quoteCheck.verified.problem,
          quote_wish: [],
          quote_objection: [],
          why_fit: 'Hacker News poker thread matching genuine poker organizer/player intent',
          whale_score: whaleScore,
          lead_tier: leadTier,
          event_month: eventMonth,
          next_anniversary_remind_at: nextAnniversaryRemindAt,
          search_query: 'hackernews:poker',
          public_keyword_reply: drafted.publicKeywordReply,
          outreach_message: drafted.outreachMessage,
          prebuilt_asset_path: drafted.prebuiltAssetPath,
        },
        venueIndex
      )
    );
    sourceTelemetry.hackernews.accepted += 1;
  }
  sourceTelemetry.hackernews.count = sourceTelemetry.hackernews.accepted;
  sourceTelemetry.hackernews.yield = sourceTelemetry.hackernews.accepted;
  sourceTelemetry.hackernews.lastSuccessAt =
    sourceTelemetry.hackernews.status === 'ok' ? nowIso : null;
  sourceTelemetry.hackernews.zeroYieldAnomaly =
    sourceTelemetry.hackernews.status !== 'ok' || sourceTelemetry.hackernews.fetched === 0;

  // Process 2D: Public Poker RSS/Atom Feeds (`platform: 'web'`, `source_kind: 'rss_feed'`)
  let rssAnyOk = false;
  let rssAny403 = false;
  let rssFirstErr = null;
  let rssHttpStatus = null;

  for (const { feed, meta } of rssSection.payloads) {
    if (meta.httpStatus !== null) rssHttpStatus = meta.httpStatus;
    if (meta.ok) rssAnyOk = true;
    else if (meta.status === 'blocked_403') rssAny403 = true;
    else if (meta.error && !rssFirstErr) rssFirstErr = meta.error;

    const rssItems = meta.ok && meta.text ? parseRssOrAtomItems(meta.text) : [];
    sourceTelemetry.rss_feed.fetched += rssItems.length;

    for (const item of rssItems) {
      const rawText = [item.title, item.description].filter(Boolean).join('. ').trim().slice(0, 4000);
      if (
        !rawText ||
        isAgilePlanningPokerNoise(rawText) ||
        !RSS_OPERATOR_RELEVANCE_RE.test(rawText)
      ) {
        continue;
      }
      const postUrl = sanitizeHttpUrl(item.link, 500);
      if (!postUrl) continue;

      const span = extractFirstRelevantVerbatimSpan(rawText);
      if (!span) continue;
      const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
      if (!quoteCheck.ok) continue;

      const author = String(item.author || `${feed.feedName}_desk`).trim().slice(0, 120);
      const normalizedHandle = normalizeHandle(author);
      const dedupKey = `web|${normalizedHandle}|${postUrl}`;
      if (seenKey.has(dedupKey)) continue;
      seenKey.add(dedupKey);

      const vertical = inferHarvestVertical(rawText, feed.defaultVertical);
      const { whaleScore, leadTier } = scoreSocialLead({
        vertical,
        rawText,
        quoteProblem: quoteCheck.verified.problem,
        publishedAt: item.pubDate || null,
        referenceDate: refDate,
      });
      const { eventMonth, nextAnniversaryRemindAt } = detectEventMonthAndAnniversary(rawText, null, refDate);
      const refCode = generateRefCode();
      const drafted = draftLeadMessages({
        vertical,
        language: 'en',
        quoteProblem: quoteCheck.verified.problem,
        refCode,
      });

      candidates.push(
        buildSocialDbInsertRow(
          {
            ref_code: refCode,
            vertical,
            language: 'en',
            platform: 'web',
            source_kind: 'rss_feed',
            author_handle: author,
            normalized_handle: normalizedHandle,
            author_url: null,
            post_url: postUrl,
            raw_text: rawText,
            published_at: item.pubDate || null,
            reference_date: refDate,
            quote_problem: quoteCheck.verified.problem,
            quote_wish: [],
            quote_objection: [],
            why_fit: `${feed.feedName} RSS feed match for poker room, club, charity, or series intent`,
            whale_score: whaleScore,
            lead_tier: leadTier,
            event_month: eventMonth,
            next_anniversary_remind_at: nextAnniversaryRemindAt,
            search_query: `rss_feed:${feed.feedName}`,
            public_keyword_reply: drafted.publicKeywordReply,
            outreach_message: drafted.outreachMessage,
            prebuilt_asset_path: drafted.prebuiltAssetPath,
          },
          venueIndex
        )
      );
      sourceTelemetry.rss_feed.accepted += 1;
    }
  }
  sourceTelemetry.rss_feed.durationMs = rssSection.durationMs;
  sourceTelemetry.rss_feed.count = sourceTelemetry.rss_feed.accepted;
  sourceTelemetry.rss_feed.yield = sourceTelemetry.rss_feed.accepted;
  sourceTelemetry.rss_feed.httpStatus = rssHttpStatus;
  sourceTelemetry.rss_feed.status = rssAnyOk ? 'ok' : rssAny403 ? 'blocked_403' : 'error';
  sourceTelemetry.rss_feed.lastSuccessAt = rssAnyOk ? nowIso : null;
  sourceTelemetry.rss_feed.error = rssAnyOk ? null : rssFirstErr;
  sourceTelemetry.rss_feed.zeroYieldAnomaly =
    sourceTelemetry.rss_feed.status !== 'ok' || sourceTelemetry.rss_feed.fetched === 0;

  // Process 2E: Google News & Bing News RSS Organizer Leads (`google_news` / `bing_news`, `news_event`)
  if (newsOrganizersSection?.telemetry?.google_news) {
    sourceTelemetry.google_news = {
      ...createEmptySourceMetric(),
      ...newsOrganizersSection.telemetry.google_news,
    };
  }
  if (newsOrganizersSection?.telemetry?.bing_news) {
    sourceTelemetry.bing_news = {
      ...createEmptySourceMetric(),
      ...newsOrganizersSection.telemetry.bing_news,
    };
  }
  for (const newsLead of Array.isArray(newsOrganizersSection?.leads)
    ? newsOrganizersSection.leads
    : []) {
    const dedupKey = `${newsLead.platform}|${newsLead.normalized_handle}|${newsLead.post_url}`;
    if (seenKey.has(dedupKey)) continue;
    seenKey.add(dedupKey);
    candidates.push(newsLead);
  }

  // Process 2F: Public Creator YouTube Atom Feeds (`youtube`, `creators`, `streamer_directory`)
  if (creatorYoutubeSection?.telemetry) {
    sourceTelemetry.youtube_creators = {
      ...createEmptySourceMetric(),
      ...creatorYoutubeSection.telemetry,
    };
  }
  for (const ytLead of Array.isArray(creatorYoutubeSection?.leads)
    ? creatorYoutubeSection.leads
    : []) {
    const dedupKey = `${ytLead.platform}|${ytLead.normalized_handle}|${ytLead.post_url}`;
    if (seenKey.has(dedupKey)) continue;
    seenKey.add(dedupKey);
    candidates.push(ytLead);
  }

  let highDemandRooms = [];
  try {
    const { data: demandRows, error: demErr } = await supabase
      .from('growth_venue_demand')
      .select('venue_key, venue_slug, venue_name, city, state, player_request_count, claim_alert_ready, stale_days')
      .or('claim_alert_ready.eq.true,stale_days.gte.45')
      .order('player_request_count', { ascending: false })
      .limit(20);
    if (!demErr && Array.isArray(demandRows)) {
      highDemandRooms = demandRows;
    }
  } catch {
    highDemandRooms = [];
  }

  // Phase 11 #1: Dedupe-Before-Cap (up to 400 raw candidates) + Per-Platform Fair-Share Quotas (app_store max 25)
  const rawCandidatePool = candidates.slice(0, 400);
  const candidateHandles = [
    ...new Set(rawCandidatePool.map((c) => c.normalized_handle).filter(Boolean)),
  ];
  const candidateUrls = [
    ...new Set(rawCandidatePool.map((c) => c.post_url).filter(Boolean)),
  ];

  const suppressedHandles = new Set();
  for (let i = 0; i < candidateHandles.length; i += 50) {
    try {
      const { data: supRows, error: supErr } = await supabase
        .from('growth_suppressions')
        .select('normalized_value')
        .eq('suppression_type', 'handle')
        // in-list: bounded max 50 harvested social handles per chunk
        .in('normalized_value', candidateHandles.slice(i, i + 50));
      if (!supErr && Array.isArray(supRows)) {
        for (const r of supRows) {
          if (r?.normalized_value) suppressedHandles.add(r.normalized_value);
        }
      }
    } catch {
      /* continue */
    }
  }

  const existingUrls = new Set();
  const existingHandles = new Set();
  for (let i = 0; i < candidateUrls.length; i += 50) {
    try {
      const { data: exUrlRows, error: exUrlErr } = await supabase
        .from('growth_social_leads')
        .select('platform, post_url, normalized_handle')
        // in-list: bounded max 50 harvested post URLs per chunk
        .in('post_url', candidateUrls.slice(i, i + 50));
      if (!exUrlErr && Array.isArray(exUrlRows)) {
        for (const r of exUrlRows) {
          if (r?.post_url) existingUrls.add(r.post_url);
          if (r?.normalized_handle && r?.post_url) {
            existingHandles.add(`${r.normalized_handle}|${r.post_url}`);
            if (r.platform) {
              existingHandles.add(`${r.platform}|${r.normalized_handle}|${r.post_url}`);
            }
          }
        }
      }
    } catch {
      /* continue */
    }
  }

  for (let i = 0; i < candidateHandles.length; i += 50) {
    try {
      const { data: exHandleRows, error: exHandleErr } = await supabase
        .from('growth_social_leads')
        .select('platform, post_url, normalized_handle')
        // in-list: bounded max 50 harvested normalized handles per chunk
        .in('normalized_handle', candidateHandles.slice(i, i + 50));
      if (!exHandleErr && Array.isArray(exHandleRows)) {
        for (const r of exHandleRows) {
          if (r?.normalized_handle && r?.post_url) {
            existingHandles.add(`${r.normalized_handle}|${r.post_url}`);
            if (r.platform) {
              existingHandles.add(`${r.platform}|${r.normalized_handle}|${r.post_url}`);
            }
          }
        }
      }
    } catch {
      /* continue */
    }
  }

  const zeroYieldCanary = computeHarvesterZeroYieldCanary(sourceTelemetry);

  const unseenCandidates = rawCandidatePool.filter(
    (c) =>
      !suppressedHandles.has(c.normalized_handle) &&
      !existingUrls.has(c.post_url) &&
      !existingHandles.has(`${c.normalized_handle}|${c.post_url}`) &&
      !existingHandles.has(`${c.platform}|${c.normalized_handle}|${c.post_url}`)
  );

  // Enforce fair-share quota: prioritize non-App-Store fresh leads and cap app_store at max 25 per tick
  const APP_STORE_FAIR_SHARE_MAX = 25;
  const HARVESTER_WRITE_CAP = 120;
  const nonAppStoreFresh = [];
  const appStoreFresh = [];
  for (const row of unseenCandidates) {
    if (row.platform === 'app_store') {
      if (appStoreFresh.length < APP_STORE_FAIR_SHARE_MAX) {
        appStoreFresh.push(row);
      }
    } else {
      nonAppStoreFresh.push(row);
    }
  }
  const freshLeads = [...nonAppStoreFresh, ...appStoreFresh].slice(0, HARVESTER_WRITE_CAP);
  const cappedCandidates = rawCandidatePool;

  // Phase 11 #4: ProPublica IRS 501(c)(3) enrichment on top 8 fresh charities leads (2.8s timeout, fail-open)
  const topFreshCharities = freshLeads
    .filter((l) => l.vertical === 'charities')
    .sort((a, b) => Number(b.whale_score || 0) - Number(a.whale_score || 0))
    .slice(0, 8);

  if (topFreshCharities.length > 0 && typeof fetchImpl === 'function') {
    await Promise.all(
      topFreshCharities.map(async (lead) => {
        try {
          const enriched = await enrichCharityLeadWithProPublica501c3(
            lead.raw_text || lead.author_handle,
            {
              state: lead.state,
              fetchImpl,
              timeoutMs: 2800,
            }
          );
          if (enriched?.matched && enriched.nonprofitEin) {
            lead.nonprofit_ein = enriched.nonprofitEin;
            lead.nonprofit_revenue_dollars = enriched.nonprofitRevenueDollars ?? null;
            lead.whale_score = Math.min(
              100,
              Math.max(0, Math.round(Number(lead.whale_score || 70) + Number(enriched.whaleScoreBoost || 0)))
            );
            lead.prebuilt_asset_path = buildPersonalizedStartAssetPath({
              vertical: lead.vertical,
              organizationName: enriched.nonprofitName,
              authorHandle: lead.author_handle,
              rawText: lead.raw_text,
              city: lead.city || '',
              state: lead.state || '',
              matchedVenueSlug: lead.matched_venue_slug || '',
              language: lead.language || 'en',
              refCode: lead.ref_code,
            });
            const approvalDraft = buildGovernanceSafeSocialDraft(lead);
            lead.admin_notes = serializeSocialLeadMeta(lead.admin_notes, {
              nonprofitName: enriched.nonprofitName,
              nonprofitEin: enriched.nonprofitEin,
              nonprofitRevenueDollars: enriched.nonprofitRevenueDollars ?? null,
              approvalDraftText: approvalDraft,
            });
          }
        } catch {
          /* fail-open ProPublica enrichment */
        }
      })
    );
  }

  let insertedSocialCount = 0;
  let insErr = null;
  let retryErr = null;
  if (!isDry && freshLeads.length > 0) {
    const toInsert = freshLeads.map((l) => ({ ...l, updated_at: nowIso }));
    const allKeys = new Set(toInsert.flatMap(Object.keys));
    for (const r of toInsert) {
      for (const k of allKeys) {
        if (!(k in r)) r[k] = null;
      }
    }
    const { data: insRows, error: primaryInsErr } = await supabase
      .from('growth_social_leads')
      .upsert(toInsert, { onConflict: 'platform,normalized_handle,post_url' })
      .select('id');
    insErr = primaryInsErr || null;
    if (!insErr && Array.isArray(insRows)) {
      insertedSocialCount = insRows.length;
    } else if (
      insErr &&
      (String(insErr.code || '') === '23514' ||
        /growth_social_leads_(?:platform|source_kind)_check|violates check constraint/i.test(
          String(insErr.message || '')
        ))
    ) {
      // Constraint-safe fallback if an older DB environment lacks widened platform/source_kind checks
      const fallbackByKey = new Map();
      for (const row of toInsert) {
        const needsPlatFallback = [
          'stackexchange',
          'hackernews',
          'google_news',
          'bing_news',
          'twoplustwo',
        ].includes(row.platform);
        const needsKindFallback = [
          'qa_question',
          'venue_b2b',
          'news_event',
          'forum_thread',
          'event_schema',
          'state_registry',
        ].includes(row.source_kind);
        const safePlatform = needsPlatFallback ? 'web' : row.platform;
        const safeKind = needsKindFallback ? 'post' : row.source_kind;
        const safeNotes = needsPlatFallback
          ? serializeSocialLeadMeta(row.admin_notes, { originalPlatform: row.platform })
          : row.admin_notes;
        fallbackByKey.set(`${safePlatform}|${row.normalized_handle}|${row.post_url}`, {
          ...row,
          platform: safePlatform,
          source_kind: safeKind,
          admin_notes: safeNotes,
        });
      }
      const { data: retryRows, error: secondaryRetryErr } = await supabase
        .from('growth_social_leads')
        .upsert([...fallbackByKey.values()], {
          onConflict: 'platform,normalized_handle,post_url',
        })
        .select('id');
      retryErr = secondaryRetryErr || null;
      if (!retryErr && Array.isArray(retryRows)) {
        insertedSocialCount = retryRows.length;
        insErr = null;
      }
    }
  }

  const upsertError = insErr?.message || retryErr?.message || null;
  const metroShardIndex = pacedNewsAndCreatorSection?.metroShard?.shardIndex ?? null;

  if (!isDry) {
    await persistHarvesterCronTelemetry(supabase, {
      sourceTelemetry,
      harvestedCount: cappedCandidates.length,
      freshCandidatesCount: freshLeads.length,
      upsertedCount: insertedSocialCount,
      upsertError,
      metroShardIndex,
      durationMs: Date.now() - runStartedMs,
      recordedAt: new Date().toISOString(),
    });

    // Phase 11 #7: Auto-promote verified non-synthetic public charity/league listings when public directory count < 6 or fresh geo-qualified event harvested
    try {
      const hasFreshGeoEvent = freshLeads.some(
        (l) =>
          (l.vertical === 'charities' || l.vertical === 'bar_leagues') &&
          ['news_event', 'event_schema', 'state_registry'].includes(l.source_kind) &&
          l.city &&
          l.state &&
          !isSyntheticGrowthRecord(l)
      );
      let publicCharityCount = 6;
      const countRes = await Promise.resolve()
        .then(() =>
          supabase
            .from('growth_charity_events')
            .select('id', { count: 'exact', head: true })
            .eq('is_public', true)
        )
        .catch(() => null);
      if (countRes && !countRes.error && typeof countRes.count === 'number') {
        publicCharityCount = countRes.count;
      }
      if (publicCharityCount < 6 || hasFreshGeoEvent) {
        await promoteVerifiedPublicEventsFromSocialLeads(supabase, {
          limit: 6,
          referenceDate: refDate,
        }).catch(() => null);
      }
    } catch {
      /* fail-open directory seeding */
    }

    // Phase 11 #27: 24/7 Club JAQK demo floor heartbeat (non-blocking)
    await runClubJaqk24x7FloorHeartbeatFromHub(supabase).catch(() => null);
  }

  // Phase 12 & 16: 100% Autonomous Multi-Source Website Scraper, Deep Contact Extractor & Auto-Outreach Dispatch
  let autonomousScrape = null;
  let autonomousOutreach = null;
  try {
    const elapsedBeforeScrapeMs = Math.max(0, Date.now() - runStartedMs);
    const dynamicScraperDeadlineMs =
      Number.isFinite(Number(options?.scraperDeadlineMs)) && Number(options.scraperDeadlineMs) > 0
        ? Number(options.scraperDeadlineMs)
        : Math.max(12000, Math.min(26000, 44000 - elapsedBeforeScrapeMs));
    autonomousScrape = await runAutonomousMultiSourceLeadScraper(supabase, {
      referenceDate: refDate,
      venueBatchSize: 24,
      socialBatchSize: 10,
      webDiscoveryBatchSize: 5,
      deadlineMs: dynamicScraperDeadlineMs,
      fetchImpl,
      dryRun: isDry,
    });
    autonomousOutreach = await runAutonomousLeadOutreachAndFollowups(supabase, {
      dryRun: isDry,
      force,
      referenceDate: refDate,
      maxTouch1: 15,
      maxTouch2: 8,
      maxTouch3: 6,
      fetchImpl,
    });
  } catch (autoErr) {
    autonomousOutreach = {
      ok: false,
      error: String(autoErr?.message || 'autonomous_pipeline_failed').slice(0, 160),
    };
  }

  const since48hIso = new Date(refDate.getTime() - 48 * 60 * 60 * 1000).toISOString();
  const since24hCountIso = new Date(refDate.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const ownerContact = await resolveOwnerAlertContact(supabase);

  const [
    socialRecentRes,
    capturedUndigestedRes,
    exactSocial24hCountRes,
    exactCaptured24hCountRes,
    exactScraped24hCountRes,
  ] = await Promise.all([
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_social_leads')
          .select(
            'id, ref_code, vertical, platform, author_handle, post_url, whale_score, quote_problem, quote_wish, prebuilt_asset_path, admin_notes, status, hourly_digest_included_at'
          )
          .neq('status', 'suppressed')
          .neq('platform', 'app_store')
          .neq('platform', 'google_play')
          .is('hourly_digest_included_at', null)
          .gte('created_at', since48hIso)
          .order('whale_score', { ascending: false })
          .limit(60)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select(
            'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, dealer_referral_code, converted_user_id, triage_status, utm_source, tool_config'
          )
          .is('parent_table_code', null)
          .is('tool_config->>hourlyDigestIncludedAt', null)
          .gte('created_at', since48hIso)
          .order('created_at', { ascending: false })
          .limit(60)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_social_leads')
          .select('id', { count: 'exact', head: true })
          .neq('status', 'suppressed')
          .neq('platform', 'app_store')
          .neq('platform', 'google_play')
          .is('hourly_digest_included_at', null)
          .gte('created_at', since24hCountIso)
      )
      .catch(() => ({ count: 0, error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .is('parent_table_code', null)
          .neq('triage_status', 'suppressed')
          .is('tool_config->>hourlyDigestIncludedAt', null)
          .gte('created_at', since24hCountIso)
      )
      .catch(() => ({ count: 0, error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .is('parent_table_code', null)
          .neq('triage_status', 'suppressed')
          .eq('utm_source', 'autonomous_scraper')
          .is('tool_config->>hourlyDigestIncludedAt', null)
          .gte('created_at', since24hCountIso)
      )
      .catch(() => ({ count: 0, error: null })),
  ]);

  const undigestedSocial = (
    !socialRecentRes?.error && Array.isArray(socialRecentRes?.data) ? socialRecentRes.data : []
  )
    .filter((r) => !isSocialLeadFilteredFromOwnerAlert(r))
    .map((r) => ({ raw: r, projected: projectSocialLeadRow(r) }))
    .filter(
      ({ raw, projected }) =>
        !projected.hourly_digest_included_at &&
        isSocialLeadEligibleForDigestOrPlaybook(projected, raw, nowMs)
    )
    .slice(0, 30);

  const allUndigestedCaptured = (
    !capturedUndigestedRes?.error && Array.isArray(capturedUndigestedRes?.data) ? capturedUndigestedRes.data : []
  )
    .filter((r) => !isCapturedLeadFilteredFromOwnerAlert(r, ownerContact))
    .map((r) => ({ raw: r, projected: projectCapturedLeadRow(r) }))
    .filter(
      ({ raw, projected }) =>
        !projected.hourly_digest_included_at &&
        isCapturedLeadEligibleForDigestOrPlaybook(projected, raw, nowMs)
    )
    .sort((a, b) => Number(b.projected.whale_score || 0) - Number(a.projected.whale_score || 0));

  const undigestedInboundHuman = allUndigestedCaptured.filter(
    ({ raw }) => !isAutonomousScraperCapturedRow(raw)
  );
  const jaqkDemoHandraisersCount = undigestedInboundHuman.filter(
    ({ raw, projected }) =>
      String(raw?.utm_source || projected?.utm_source || '').trim().toLowerCase() ===
        'jaqk_in_demo_clone' || Boolean(raw?.tool_config?.jaqkDemoHandraiserAt)
  ).length;
  const undigestedScrapedContacts = allUndigestedCaptured.filter(({ raw }) =>
    isAutonomousScraperCapturedRow(raw)
  );
  const undigestedCaptured = allUndigestedCaptured.slice(0, 30);
  const topDigestRoomCandidate =
    undigestedInboundHuman[0]?.projected || undigestedScrapedContacts[0]?.projected || null;
  const topProspectOrganization = topDigestRoomCandidate
    ? sanitizeDashes(
        topDigestRoomCandidate.organization_name ||
          topDigestRoomCandidate.matched_venue_name ||
          topDigestRoomCandidate.display_name ||
          topDigestRoomCandidate.table_code ||
          'Top Prospect'
      )
    : null;
  const topProspectJaqkDemoUrl = topDigestRoomCandidate
    ? buildPersonalizedProspectJaqkUrl(topDigestRoomCandidate, SITE_ORIGIN)
    : null;

  const newScrapedContactsCount =
    undigestedScrapedContacts.length > 0
      ? Math.max(
          undigestedScrapedContacts.length,
          !exactScraped24hCountRes?.error ? Number(exactScraped24hCountRes?.count || 0) : 0
        )
      : 0;
  const rawExactCaptured24h = !exactCaptured24hCountRes?.error
    ? Number(exactCaptured24hCountRes?.count || 0)
    : 0;
  const newInboundCount =
    undigestedInboundHuman.length > 0
      ? Math.max(
          undigestedInboundHuman.length,
          rawExactCaptured24h >= newScrapedContactsCount
            ? rawExactCaptured24h - newScrapedContactsCount
            : undigestedInboundHuman.length
        )
      : 0;
  const trueUndigestedCapturedCount = newInboundCount + newScrapedContactsCount;
  const trueUndigestedSocialCount =
    undigestedSocial.length > 0
      ? Math.max(
          undigestedSocial.length,
          !exactSocial24hCountRes?.error ? Number(exactSocial24hCountRes?.count || 0) : 0
        )
      : 0;

  const dryReplyableFreshCount = isDry
    ? freshLeads.filter(
        (l) =>
          l.platform !== 'app_store' &&
          l.platform !== 'google_play' &&
          !isSocialLeadFilteredFromOwnerAlert(l)
      ).length
    : 0;
  const totalUndigested =
    trueUndigestedSocialCount + trueUndigestedCapturedCount + dryReplyableFreshCount;

  if (totalUndigested === 0) {
    return {
      ok: true,
      dry: isDry,
      dryRun: isDry,
      harvestedCandidates: cappedCandidates.length,
      freshCandidatesCount: freshLeads.length,
      insertedSocialCount,
      upsertError,
      metroShardIndex,
      newInboundCount: 0,
      newScrapedContactsCount: 0,
      inboundHumanCount: 0,
      scrapedContactCount: 0,
      undigestedSocialCount: 0,
      undigestedCapturedCount: 0,
      highDemandRoomsCount: highDemandRooms.length,
      zeroYieldCanary,
      sourceTelemetry,
      autonomousScrape,
      autonomousOutreach,
      digestSent: false,
      reason: 'zero_new_leads',
    };
  }

  if (isDry) {
    return {
      ok: true,
      dry: true,
      dryRun: true,
      harvestedCandidates: cappedCandidates.length,
      freshCandidates: freshLeads.length,
      freshCandidatesCount: freshLeads.length,
      upsertError,
      metroShardIndex,
      newInboundCount,
      newScrapedContactsCount,
      jaqkDemoHandraisersCount,
      topProspectOrganization,
      topProspectJaqkDemoUrl,
      inboundHumanCount: newInboundCount,
      scrapedContactCount: newScrapedContactsCount,
      undigestedSocialCount: undigestedSocial.length,
      undigestedCapturedCount: undigestedCaptured.length,
      highDemandRoomsCount: highDemandRooms.length,
      zeroYieldCanary,
      sourceTelemetry,
      autonomousScrape,
      autonomousOutreach,
      digestSent: false,
      reason: 'dry_run',
    };
  }

  const digestSlot = getScheduledOwnerLeadDigestSlotCt(refDate);
  if (!force && !digestSlot.allowed) {
    return {
      ok: true,
      dry: false,
      dryRun: false,
      harvestedCandidates: cappedCandidates.length,
      freshCandidatesCount: freshLeads.length,
      insertedSocialCount,
      upsertError,
      metroShardIndex,
      newInboundCount,
      newScrapedContactsCount,
      jaqkDemoHandraisersCount,
      topProspectOrganization,
      topProspectJaqkDemoUrl,
      inboundHumanCount: newInboundCount,
      scrapedContactCount: newScrapedContactsCount,
      undigestedSocialCount: undigestedSocial.length,
      undigestedCapturedCount: undigestedCaptured.length,
      highDemandRoomsCount: highDemandRooms.length,
      zeroYieldCanary,
      sourceTelemetry,
      autonomousScrape,
      autonomousOutreach,
      digestSent: false,
      bellOk: false,
      scheduledDigestHoursCt: OWNER_LEAD_DIGEST_HOURS_CT,
      chicagoHour: digestSlot.hour,
      reason: 'held_until_scheduled_digest_window',
    };
  }

  if (!force && digestSlot.slotKey && (await hasOwnerLeadDigestFiredForSlot(supabase, digestSlot.slotKey))) {
    return {
      ok: true,
      dry: false,
      dryRun: false,
      harvestedCandidates: cappedCandidates.length,
      freshCandidatesCount: freshLeads.length,
      insertedSocialCount,
      upsertError,
      metroShardIndex,
      newInboundCount,
      newScrapedContactsCount,
      inboundHumanCount: newInboundCount,
      scrapedContactCount: newScrapedContactsCount,
      undigestedSocialCount: undigestedSocial.length,
      undigestedCapturedCount: undigestedCaptured.length,
      highDemandRoomsCount: highDemandRooms.length,
      zeroYieldCanary,
      sourceTelemetry,
      autonomousScrape,
      autonomousOutreach,
      digestSent: false,
      bellOk: false,
      digestSlotKey: digestSlot.slotKey,
      reason: 'already_sent_for_digest_window',
    };
  }

  const emailedInbound = undigestedInboundHuman.slice(0, 12);
  const emailedScraped = undigestedScrapedContacts.slice(0, 12);
  const emailedCaptured = [...emailedInbound, ...emailedScraped];
  const emailedSocial = undigestedSocial.slice(0, 15);
  const sinceDigest24hIso = new Date(refDate.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const autonomousScorecard = await summarizeAutonomousOutreachWindow(supabase, {
    sinceIso: sinceDigest24hIso,
    referenceDate: refDate,
  }).catch(() => ({
    sinceIso: sinceDigest24hIso,
    websitesCrawled: 0,
    emailsExtracted: 0,
    autoEmailsSent: 0,
    verifiedHumanClicks: 0,
    demoSessionsLaunched: 0,
    inboundReplies: 0,
    humanClicksCount: 0,
    demosExploredCount: 0,
    roiModeledCount: 0,
    ownerProposalsCount: 0,
    trialsProvisionedCount: 0,
  }));
  const closingVelocity = {
    humanClicksCount: Number(autonomousScorecard.humanClicksCount || 0),
    demosExploredCount: Number(autonomousScorecard.demosExploredCount || 0),
    roiModeledCount: Number(autonomousScorecard.roiModeledCount || 0),
    ownerProposalsCount: Number(autonomousScorecard.ownerProposalsCount || 0),
    trialsProvisionedCount: Number(autonomousScorecard.trialsProvisionedCount || 0),
  };
  const batchIdsSig = [
    ...emailedCaptured.map(({ raw }) => `c:${raw.id}`),
    ...emailedSocial.map(({ raw }) => `s:${raw.id}`),
  ].join('|');
  const batchHash = createHash('sha256').update(batchIdsSig).digest('hex').slice(0, 12);
  const slotTitlePrefix = digestSlot.label ? `${digestSlot.label} Lead Digest` : 'Lead Digest';
  const effectiveSlotKey = digestSlot.slotKey || `${digestSlot.isoDate}-manual-${nowIso.slice(11, 16)}`;
  const autoEmailedNote =
    Number(autonomousOutreach?.touch1SentCount || 0) > 0
      ? `, ${Number(autonomousOutreach.touch1SentCount)} Auto-Contacted`
      : '';
  const velocityDigestNote =
    closingVelocity.humanClicksCount +
      closingVelocity.demosExploredCount +
      closingVelocity.roiModeledCount +
      closingVelocity.ownerProposalsCount +
      closingVelocity.trialsProvisionedCount >
    0
      ? ` | 24h Closing: ${closingVelocity.humanClicksCount} Click(s), ${closingVelocity.demosExploredCount} Demo(s), ${closingVelocity.roiModeledCount} ROI Model(s), ${closingVelocity.ownerProposalsCount} Proposal(s), ${closingVelocity.trialsProvisionedCount} Trial(s)`
      : '';

  const digestCrmPath = `/admin/growth-leads?tab=${newInboundCount > 0 ? 'captured' : 'auto_outreach&view=awaiting_review'}`;
  const crmUrl = buildPublicUrl(digestCrmPath);
  const awaitingReviewUrl = buildPublicUrl('/admin/growth-leads?tab=auto_outreach&view=awaiting_review');
  const hotJaqkOutreachVisitors = await loadAttributedJaqkDigestPriorityProspects(supabase, {
    sinceIso: sinceDigest24hIso,
  });
  const hotJaqkDigestHtml = renderHotJaqkDigestPriorityHtml(hotJaqkOutreachVisitors, awaitingReviewUrl);
  const hotJaqkDigestTextLines = renderHotJaqkDigestPriorityText(hotJaqkOutreachVisitors, awaitingReviewUrl);
  const handraiserNote =
    jaqkDemoHandraisersCount > 0
      ? `, ${jaqkDemoHandraisersCount} Club JAQK In-Demo Clone Hand-Raiser(s)`
      : '';
  const hotJaqkBodyNote =
    hotJaqkOutreachVisitors.length > 0
      ? ` [#1 Hot Priority: ${hotJaqkOutreachVisitors.length} Attributed Club JAQK Prospect(s)] `
      : '';
  const notifyRes = await deliverOwnerNotification(
    supabase,
    {
      userId: OWNER_USER_ID,
      type: 'system',
      title: `${slotTitlePrefix}: ${newInboundCount} Inbound Funnel Lead${newInboundCount === 1 ? '' : 's'} & ${newScrapedContactsCount} Scraped Venue Contact${newScrapedContactsCount === 1 ? '' : 's'}`,
      body: `${hotJaqkBodyNote}${newInboundCount} Inbound Funnel Lead(s)${handraiserNote}, ${newScrapedContactsCount} Scraped Venue Contact(s), ${trueUndigestedSocialCount} Public Intent Thread(s), ${highDemandRooms.length} High-Demand Unclaimed Room(s)${autoEmailedNote}${velocityDigestNote}.`,
      url: hotJaqkOutreachVisitors.length > 0 ? '/admin/growth-leads?tab=auto_outreach&view=awaiting_review' : digestCrmPath,
      tag: `growth-lead-digest-${effectiveSlotKey}-${batchHash}`,
      data: {
        source: 'growth-scheduled-lead-digest',
        digestSlotKey: effectiveSlotKey,
        newInboundCount,
        newScrapedContactsCount,
        jaqkDemoHandraisersCount,
        hotJaqkProspectsCount: hotJaqkOutreachVisitors.length,
        awaitingReviewUrl,
        topProspectOrganization,
        topProspectJaqkDemoUrl,
        undigestedCaptured: trueUndigestedCapturedCount,
        undigestedSocial: trueUndigestedSocialCount,
        previewCapturedCount: emailedCaptured.length,
        previewSocialCount: undigestedSocial.length,
        ...closingVelocity,
      },
    },
    notifyFn
  );

  let emailSent = false;

  if (
    ownerContact.email &&
    !(await isContactSuppressed(supabase, ownerContact.email, null))
  ) {
    const renderDigestCapturedCard = ({ raw, projected: c }, borderHex = '#1e3a5f') => {
      const triage = buildOwnerTriageActionUrls('captured', c.id);
      const leadCrmUrl = buildPublicUrl(
        `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(c.id))}`
      );
      const personalizedJaqkUrl = buildPersonalizedProspectJaqkUrl(c, SITE_ORIGIN);
      const isJaqkCloneHandraiser =
        String(raw?.utm_source || c.utm_source || '').trim().toLowerCase() ===
          'jaqk_in_demo_clone' || Boolean(raw?.tool_config?.jaqkDemoHandraiserAt);
      const label = sanitizeDashes(
        c.organization_name || c.matched_venue_name || c.display_name || c.table_code || 'Organizer'
      );
      return [
        `<div style="background:#081121;border:1px solid ${isJaqkCloneHandraiser ? '#5cc8fb' : borderHex};padding:12px 14px;margin-bottom:10px;">`,
        `<div style="font-size:14px;font-weight:800;color:#f8fafc;">${isJaqkCloneHandraiser ? '[CLUB JAQK CLONE HAND-RAISER] ' : ''}${escapeHtml(label)} (Score ${Number(c.whale_score || 68)} | ${escapeHtml(c.vertical)})</div>`,
        `<div style="font-size:12px;color:#cbd5e1;margin:4px 0 8px;">${escapeHtml([c.email, c.phone_e164, c.city, c.state].filter(Boolean).join(' | '))}</div>`,
        `<a href="${escapeHtml(leadCrmUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Open Lead</a>`,
        `<a href="${escapeHtml(personalizedJaqkUrl)}" style="color:#7dd3fc;font-size:12px;font-weight:700;margin-right:10px;">1-Tap JAQK Demo Link</a>`,
        `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#5cc8fb;font-size:12px;font-weight:700;margin-right:10px;">Mark Contacted</a>`,
        `<a href="${escapeHtml(triage.vipStarredUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Star VIP</a>`,
        `<a href="${escapeHtml(triage.snooze7dUrl)}" style="color:#cbd5e1;font-size:12px;margin-right:10px;">Snooze 7d</a>`,
        `<a href="${escapeHtml(triage.suppressUrl)}" style="color:#f87171;font-size:12px;">Suppress</a>`,
        '</div>',
      ].join('');
    };

    const inboundRowsHtml = emailedInbound.map((entry) => renderDigestCapturedCard(entry, '#38bdf8')).join('');
    const scrapedRowsHtml = emailedScraped.map((entry) => renderDigestCapturedCard(entry, '#1e3a5f')).join('');

    const socialRowsHtml = emailedSocial
      .map(({ projected: s }) => {
        const triage = buildOwnerTriageActionUrls('social', s.id);
        const draft = sanitizeDashes(s.approval_draft_text || buildGovernanceSafeSocialDraft(s));
        return [
          '<div style="background:#081121;border:1px solid #1e293b;padding:12px 14px;margin-bottom:10px;">',
          `<div style="font-size:14px;font-weight:800;color:#f8fafc;">@${escapeHtml(s.author_handle)} on ${escapeHtml(s.platform)} (Score ${Number(s.whale_score || 60)})</div>`,
          `<div style="font-size:12px;color:#94a3b8;margin:6px 0;"><strong>Disclosure Draft:</strong> ${escapeHtml(draft)}</div>`,
          `<a href="${escapeHtml(s.post_url)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:12px;">Open Thread</a>`,
          `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#5cc8fb;font-size:12px;font-weight:700;margin-right:10px;">Mark Contacted</a>`,
          `<a href="${escapeHtml(triage.vipStarredUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Star VIP</a>`,
          `<a href="${escapeHtml(triage.snooze7dUrl)}" style="color:#cbd5e1;font-size:12px;margin-right:10px;">Snooze 7d</a>`,
          `<a href="${escapeHtml(triage.suppressUrl)}" style="color:#f87171;font-size:12px;">Suppress</a>`,
          '</div>',
        ].join('');
      })
      .join('');

    const renderedCount = totalUndigested;
    const subject = `${slotTitlePrefix} (${newInboundCount} Inbound, ${newScrapedContactsCount} Scraped) - Smarter.Poker`;
    const scorecardHtml = [
      '<div style="background:#081121;border:1px solid #1e3a5f;padding:10px 14px;margin:0 0 14px;font-size:12px;color:#cbd5e1;">',
      '<div style="font-weight:800;color:#38bdf8;margin-bottom:4px;">Digest Bucket Breakdown &amp; 24h Closing Velocity</div>',
      `<div style="margin-bottom:4px;">Inbound Funnel Leads: <strong>${newInboundCount}</strong>${jaqkDemoHandraisersCount > 0 ? ` (Club JAQK Clone Hand-Raisers: <strong>${jaqkDemoHandraisersCount}</strong>)` : ''} | Scraped Venue Contacts: <strong>${newScrapedContactsCount}</strong> | Public Intent Threads: <strong>${trueUndigestedSocialCount}</strong></div>`,
      `<div>Sites Crawled: <strong>${Number(autonomousScorecard.websitesCrawled || 0)}</strong> | Emails Extracted: <strong>${Number(autonomousScorecard.emailsExtracted || 0)}</strong> | Auto-Emails Sent: <strong>${Number(autonomousScorecard.autoEmailsSent || 0)}</strong> | Inbound Replies: <strong>${Number(autonomousScorecard.inboundReplies || 0)}</strong></div>`,
      `<div style="margin-top:4px;">Human Clicks: <strong>${closingVelocity.humanClicksCount}</strong> | Demos Explored: <strong>${closingVelocity.demosExploredCount}</strong> | ROI Modeled: <strong>${closingVelocity.roiModeledCount}</strong> | Owner Proposals: <strong>${closingVelocity.ownerProposalsCount}</strong> | Trials Provisioned: <strong>${closingVelocity.trialsProvisionedCount}</strong></div>`,
      topProspectJaqkDemoUrl
        ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #1e293b;">Top Room 1-Tap JAQK Demo (${escapeHtml(topProspectOrganization || 'Top Prospect')}): <a href="${escapeHtml(topProspectJaqkDemoUrl)}" style="color:#5cc8fb;font-weight:700;">${escapeHtml(topProspectJaqkDemoUrl)}</a></div>`
        : '',
      '</div>',
    ].join('');
    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:26px 22px;max-width:640px;margin:0 auto;border:1px solid #1d4ed8;">',
      `<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">${escapeHtml(slotTitlePrefix.toUpperCase())} (8 AM / 12 PM / 5 PM CT)</div>`,
      `<h1 style="font-size:20px;margin:10px 0 14px;color:#f8fafc;">${newInboundCount} Inbound Funnel Leads &amp; ${newScrapedContactsCount} Scraped Venue Contacts</h1>`,
      scorecardHtml,
      hotJaqkDigestHtml,
      `<h2 style="font-size:15px;color:#5cc8fb;margin:16px 0 8px;">Inbound Funnel Leads (${newInboundCount})</h2>${inboundRowsHtml || '<p style="font-size:12px;color:#94a3b8;margin:0 0 10px;">Zero new human inbound funnel leads in this window.</p>'}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Scraped Venue Contacts (${newScrapedContactsCount})</h2>${scrapedRowsHtml || '<p style="font-size:12px;color:#94a3b8;margin:0 0 10px;">Zero new background scraped venue contacts in this window.</p>'}`,
      socialRowsHtml ? `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Public Intent Threads (${trueUndigestedSocialCount})</h2>${socialRowsHtml}` : '',
      `<p style="margin:16px 0;"><a href="${escapeHtml(awaitingReviewUrl)}" style="display:inline-block;padding:10px 18px;background:#00d4ff;color:#0b1220;font-weight:800;font-size:14px;text-decoration:none;margin-right:10px;">Review &amp; Approve Verified Drafts</a><a href="${escapeHtml(crmUrl)}" style="display:inline-block;padding:10px 18px;background:#131e32;color:#f8fafc;border:1px solid #38bdf8;font-weight:700;font-size:14px;text-decoration:none;">Open Growth Leads Command Center</a></p>`,
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `Scheduled 3x/Day Lead Digest (8:00 AM, 12:00 PM &amp; 5:00 PM CT - Sent Only When New Undigested Leads Exist). <a href="${escapeHtml(crmUrl)}" style="color:#38bdf8;">Manage In Growth Leads CRM</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const textLines = [
      `SMARTER.POKER ${slotTitlePrefix.toUpperCase()}`,
      `Inbound Funnel Leads: ${newInboundCount} | Scraped Venue Contacts: ${newScrapedContactsCount} | Public Intent Threads: ${trueUndigestedSocialCount} (${renderedCount} Total)`,
      `24h Autonomous Outreach Machine: ${Number(autonomousScorecard.websitesCrawled || 0)} Sites Crawled | ${Number(autonomousScorecard.emailsExtracted || 0)} Emails Extracted | ${Number(autonomousScorecard.autoEmailsSent || 0)} Auto-Sent | ${Number(autonomousScorecard.inboundReplies || 0)} Replies`,
      `24h Closing Velocity: ${closingVelocity.humanClicksCount} Human Clicks | ${closingVelocity.demosExploredCount} Demos Explored | ${closingVelocity.roiModeledCount} ROI Modeled | ${closingVelocity.ownerProposalsCount} Owner Proposals | ${closingVelocity.trialsProvisionedCount} Trials Provisioned`,
      `Review & Approve Verified Outreach Drafts: ${awaitingReviewUrl}`,
      ...hotJaqkDigestTextLines,
      '',
      `INBOUND FUNNEL LEADS (${newInboundCount}):`,
      ...emailedInbound.map(({ projected: c }) => {
        const triage = buildOwnerTriageActionUrls('captured', c.id);
        return sanitizeDashes(
          `- [Inbound ${c.vertical}] ${c.organization_name || c.display_name || c.table_code} (Score ${c.whale_score || 68}) | Contacted: ${triage.contactedUrl}`
        );
      }),
      '',
      `SCRAPED VENUE CONTACTS (${newScrapedContactsCount}):`,
      ...emailedScraped.map(({ projected: c }) => {
        const triage = buildOwnerTriageActionUrls('captured', c.id);
        return sanitizeDashes(
          `- [Scraped ${c.vertical}] ${c.organization_name || c.display_name || c.table_code} (Score ${c.whale_score || 68}) | Contacted: ${triage.contactedUrl}`
        );
      }),
      ...emailedSocial.map(({ projected: s }) => {
        const triage = buildOwnerTriageActionUrls('social', s.id);
        const draft = sanitizeDashes(s.approval_draft_text || buildGovernanceSafeSocialDraft(s));
        return [
          `- [${s.platform}] @${s.author_handle}: ${s.post_url}`,
          `  Draft: ${draft}`,
          `  Contacted: ${triage.contactedUrl}`,
        ].join('\n');
      }),
      '',
      `Manage In Growth Leads CRM: ${crmUrl}`,
      FOOTER_POSTAL_LINE,
    ];

    const mailRes = await sendTransactionalEmail({
      to: ownerContact.email,
      subject,
      html,
      text: textLines.join('\n'),
      idempotencyKey: `growth-lead-digest-${effectiveSlotKey}-${batchHash}`,
      fetchImpl,
    });
    emailSent = Boolean(mailRes?.ok);
  }

  const canMarkDigested = emailSent === true || (!ownerContact.email && Boolean(notifyRes?.ok));
  if (canMarkDigested) {
    for (const { raw } of emailedSocial) {
      if (!raw?.id) continue;
      const nextNotes = serializeSocialLeadMeta(raw.admin_notes, {
        hourlyDigestIncludedAt: nowIso,
      });
      try {
        const upd = supabase.from('growth_social_leads').update({
          hourly_digest_included_at: nowIso,
          admin_notes: nextNotes,
          updated_at: nowIso,
        });
        if (upd && typeof upd.eq === 'function') {
          const { data: sUpd, error: sErr } = await upd.eq('id', raw.id).select('id');
          if (sErr) void sUpd;
        } else if (upd && typeof upd.in === 'function') {
          // in-list: bounded single social lead ID fallback for lightweight mocks
          const { data: sUpd, error: sErr } = await upd.in('id', [raw.id]).select('id');
          if (sErr) void sUpd;
        }
      } catch {
        /* fail-soft digest stamp */
      }
    }

    for (const { raw } of emailedCaptured) {
      if (!raw?.id) continue;
      const nextTc = {
        ...(raw.tool_config && typeof raw.tool_config === 'object' ? raw.tool_config : {}),
        hourlyDigestIncludedAt: nowIso,
      };
      try {
        const upd = supabase
          .from('growth_captured_leads')
          .update({ tool_config: nextTc, updated_at: nowIso });
        if (upd && typeof upd.eq === 'function') {
          const { data: cUpd, error: cErr } = await upd.eq('id', raw.id).select('id');
          if (cErr) void cUpd;
        }
      } catch {
        /* fail-soft captured digest stamp */
      }
    }
  }

  return {
    ok: true,
    dry: false,
    dryRun: false,
    harvestedCandidates: cappedCandidates.length,
    freshCandidatesCount: freshLeads.length,
    insertedSocialCount,
    upsertError,
    metroShardIndex,
    newInboundCount,
    newScrapedContactsCount,
    jaqkDemoHandraisersCount,
    topProspectOrganization,
    topProspectJaqkDemoUrl,
    inboundHumanCount: newInboundCount,
    scrapedContactCount: newScrapedContactsCount,
    undigestedSocialCount: trueUndigestedSocialCount,
    undigestedCapturedCount: trueUndigestedCapturedCount,
    emailedSocialCount: canMarkDigested ? emailedSocial.length : 0,
    emailedCapturedCount: canMarkDigested ? emailedCaptured.length : 0,
    emailedInboundCount: canMarkDigested ? emailedInbound.length : 0,
    emailedScrapedContactsCount: canMarkDigested ? emailedScraped.length : 0,
    highDemandRoomsCount: highDemandRooms.length,
    zeroYieldCanary,
    sourceTelemetry,
    autonomousScrape,
    autonomousOutreach,
    autonomousScorecard,
    closingVelocity,
    ...closingVelocity,
    digestSent: Boolean(emailSent || notifyRes?.ok),
    emailSent,
    bellOk: Boolean(notifyRes?.ok),
  };
}

export const runGrowthLeadHarvester = runHourlyPublicLeadHarvesterAndDigest;

export async function runCloudSocialHarvester(supabaseOrOptions, maybeOptions = {}) {
  if (supabaseOrOptions && typeof supabaseOrOptions.from === 'function') {
    return runHourlyPublicLeadHarvesterAndDigest(supabaseOrOptions, maybeOptions);
  }
  const opts =
    supabaseOrOptions && typeof supabaseOrOptions === 'object' ? supabaseOrOptions : maybeOptions;
  const noopSb = {
    from() {
      const chain = {
        select: () => chain,
        eq: () => chain,
        neq: () => chain,
        is: () => chain,
        in: () => chain,
        or: () => chain,
        gte: () => chain,
        order: () => chain,
        limit: async () => ({ data: [], error: null }),
      };
      return chain;
    },
  };
  return runHourlyPublicLeadHarvesterAndDigest(noopSb, { ...opts, dryRun: true });
}

export async function loadUnifiedFirstPartyB2BPipeline(
  sb,
  { limitPerTable = 25 } = {}
) {
  const safeLimit = Math.max(1, Math.min(100, Math.round(Number(limitPerTable) || 25)));
  const emptyResult = {
    commanderLeads: [],
    onboardingLeads: [],
    dealerMarketplace: [],
    equipmentRentals: [],
    homeGroups: [],
    activeVendorRfps: [],
    counts: {
      commanderLeads: 0,
      onboardingLeads: 0,
      dealerMarketplace: 0,
      equipmentRentals: 0,
      homeGroups: 0,
      activeVendorRfps: 0,
    },
    totalCount: 0,
  };
  if (!sb || typeof sb.from !== 'function') return emptyResult;

  const safeSelect = (table, cols, applyFilters = null) =>
    Promise.resolve()
      .then(() => {
        let q = sb.from(table).select(cols);
        if (typeof applyFilters === 'function') {
          q = applyFilters(q) || q;
        }
        if (q && typeof q.order === 'function') {
          q = q.order('created_at', { ascending: false });
        }
        if (q && typeof q.limit === 'function') {
          return q.limit(safeLimit);
        }
        return q;
      })
      .catch(() => ({ data: [], error: null }));

  const [
    cmdLeadsRes,
    onboardingRes,
    dealersRes,
    rentalsRes,
    homeGroupsRes,
    vendorRfpsRes,
  ] = await Promise.all([
    safeSelect(
      'commander_leads',
      'id, email, interested_plan, status, source, referrer, notes, visit_count, last_activity, created_at'
    ),
    safeSelect(
      'commander_onboarding_leads',
      'id, venue_name, contact_name, email, phone, city, state, table_count, current_system, status, source, demo_scheduled_at, notes, created_at, updated_at'
    ),
    safeSelect(
      'commander_dealer_marketplace',
      'id, dealer_id, name, service_area, games_offered, hourly_rate, rating, status, verified, created_at',
      (q) => (typeof q?.neq === 'function' ? q.neq('status', 'inactive') : q)
    ),
    safeSelect(
      'commander_equipment_rentals',
      'id, vendor_id, name, category, service_area, daily_rate, weekly_rate, available, created_at',
      (q) => (typeof q?.eq === 'function' ? q.eq('available', true) : q)
    ),
    safeSelect(
      'commander_home_groups',
      'id, owner_id, name, club_code, city, state, member_count, max_players, games_hosted, frequency, default_game_type, is_charity, charity_beneficiary, is_active, last_activity_at, created_at',
      (q) => (typeof q?.eq === 'function' ? q.eq('is_active', true) : q)
    ),
    safeSelect(
      'growth_captured_leads',
      'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, expected_players, table_count, triage_status, whale_score, vendor_rfp_requested, vendor_rfp_matched_at, converted_user_id, tool_config, created_at',
      (q) => {
        let next = q;
        if (typeof next?.eq === 'function') next = next.eq('vendor_rfp_requested', true);
        if (typeof next?.neq === 'function') next = next.neq('triage_status', 'suppressed');
        return next;
      }
    ),
  ]);

  const toCleanArray = (res) => (!res?.error && Array.isArray(res?.data) ? res.data : []);
  const isOwnerRecord = (r) => {
    const uid = r?.owner_id || r?.user_id || r?.dealer_id || r?.vendor_id || r?.converted_user_id;
    return Boolean(uid && String(uid).trim() === String(OWNER_USER_ID));
  };

  const commanderLeads = toCleanArray(cmdLeadsRes).filter(
    (r) =>
      !isOwnerRecord(r) &&
      !isSyntheticGrowthRecord(r) &&
      !isSyntheticOrInternalLeadContact({ email: r?.email, notes: r?.notes })
  );
  const onboardingLeads = toCleanArray(onboardingRes).filter(
    (r) =>
      !isOwnerRecord(r) &&
      !isSyntheticGrowthRecord(r) &&
      !isSyntheticOrInternalLeadContact({
        email: r?.email,
        displayName: r?.contact_name,
        organizationName: r?.venue_name,
        notes: r?.notes,
      })
  );
  const dealerMarketplace = toCleanArray(dealersRes).filter(
    (r) =>
      r?.status !== 'inactive' &&
      !isOwnerRecord(r) &&
      !isSyntheticGrowthRecord(r)
  );
  const equipmentRentals = toCleanArray(rentalsRes).filter(
    (r) =>
      r?.available === true &&
      !isOwnerRecord(r) &&
      !isSyntheticGrowthRecord(r)
  );
  const homeGroups = toCleanArray(homeGroupsRes).filter(
    (r) =>
      r?.is_active !== false &&
      !isOwnerRecord(r) &&
      !isSyntheticGrowthRecord(r)
  );
  const activeVendorRfps = toCleanArray(vendorRfpsRes)
    .filter(
      (r) =>
        r?.vendor_rfp_requested === true &&
        r?.triage_status !== 'suppressed' &&
        !r?.tool_config?.isSyntheticProbe &&
        !isOwnerRecord(r) &&
        !isSyntheticGrowthRecord(r) &&
        !isSyntheticOrInternalLeadContact({
          email: r?.email,
          displayName: r?.display_name,
          organizationName: r?.organization_name,
          userId: r?.converted_user_id,
          ownerUserId: OWNER_USER_ID,
        })
    )
    .map(projectCapturedLeadRow);

  const counts = {
    commanderLeads: commanderLeads.length,
    onboardingLeads: onboardingLeads.length,
    dealerMarketplace: dealerMarketplace.length,
    equipmentRentals: equipmentRentals.length,
    homeGroups: homeGroups.length,
    activeVendorRfps: activeVendorRfps.length,
  };
  const totalCount =
    counts.commanderLeads +
    counts.onboardingLeads +
    counts.dealerMarketplace +
    counts.equipmentRentals +
    counts.homeGroups +
    counts.activeVendorRfps;

  return {
    commanderLeads,
    onboardingLeads,
    dealerMarketplace,
    equipmentRentals,
    homeGroups,
    activeVendorRfps,
    vendorRfps: activeVendorRfps,
    counts,
    totalCount,
  };
}

const NATIONWIDE_SERVICE_AREA_RE =
  /^(?:nationwide|national|all\s*50\s*states|all\s+states|united\s+states|usa|u\.s\.a\.)$/i;

export function matchesServiceArea(serviceArea, { city = null, state = null } = {}) {
  const entries = (
    Array.isArray(serviceArea)
      ? serviceArea
      : typeof serviceArea === 'string' && serviceArea.trim()
        ? serviceArea.split(/[,;/|]+/)
        : []
  )
    .map((x) => String(x || '').trim())
    .filter(Boolean);

  if (entries.length === 0) return false;

  const cleanCity = typeof city === 'string' && city.trim() ? city.trim() : null;
  const cleanCityLower = cleanCity ? cleanCity.toLowerCase() : '';
  const cleanState = normalizeUsStateCode(state);

  for (const entry of entries) {
    if (NATIONWIDE_SERVICE_AREA_RE.test(entry)) {
      return true;
    }
  }

  // When state is null/empty, require explicit nationwide (checked above) or direct city match
  if (!cleanState) {
    if (!cleanCityLower) return false;
    for (const entry of entries) {
      const entryLower = entry.toLowerCase();
      if (entryLower === cleanCityLower) return true;
      const commaIdx = entryLower.indexOf(',');
      if (commaIdx > 0 && entryLower.slice(0, commaIdx).trim() === cleanCityLower) {
        return true;
      }
      const geo = extractGeoFromPokerText(entry);
      if (geo.city && geo.city.toLowerCase() === cleanCityLower) return true;
    }
    return false;
  }

  // cleanState is present (e.g. 'TX' or 'NV')
  for (const entry of entries) {
    const directState = normalizeUsStateCode(entry);
    if (directState) {
      if (directState === cleanState) return true;
      continue;
    }

    const entryLower = entry.toLowerCase();
    // Unambiguous US city -> state map (e.g. "Las Vegas" -> "NV", "Henderson" -> "NV")
    const knownLoc = UNAMBIGUOUS_US_POKER_LOCATIONS.find((loc) => loc.phrase === entryLower);
    if (knownLoc) {
      if (knownLoc.state === cleanState) return true;
      continue;
    }

    const geo = extractGeoFromPokerText(entry);
    if (geo.state) {
      if (geo.state === cleanState) return true;
      continue;
    }

    // Bare uppercase 2-letter state tokens inside composite strings like "DFW / TX"
    if (new RegExp(`(?:^|[^A-Za-z])${cleanState}(?:$|[^A-Za-z])`).test(entry)) {
      return true;
    }

    // Exact city match when entry carries no conflicting state
    if (cleanCityLower && entryLower === cleanCityLower) {
      return true;
    }
  }

  return false;
}

export async function matchVendorRfpProvidersAndAlert(
  supabase,
  leadRow,
  {
    skipOwnerAlert = false,
    fetchImpl = globalThis.fetch,
    notifyFn = null,
    now = new Date(),
  } = {}
) {
  const existingTc =
    leadRow?.tool_config && typeof leadRow.tool_config === 'object' && !Array.isArray(leadRow.tool_config)
      ? leadRow.tool_config
      : {};
  const rawStateCandidate =
    leadRow?.state ||
    existingTc.state ||
    existingTc.stateGuideCode ||
    existingTc.leagueState ||
    '';
  const cleanState = normalizeUsStateCode(rawStateCandidate);
  const rawCityCandidate =
    leadRow?.city || existingTc.city || existingTc.leagueCity || '';
  const cleanCity =
    typeof rawCityCandidate === 'string' && rawCityCandidate.trim()
      ? rawCityCandidate.trim().slice(0, 80)
      : null;
  const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();

  if (!supabase || typeof supabase.from !== 'function') {
    return {
      requested: true,
      state: cleanState,
      city: cleanCity,
      matchedVendorsCount: 0,
      matchedDealersCount: 0,
      matchedVendorNames: [],
      matchedDealerNames: [],
    };
  }

  const [capturedVendorsRes, dealerAmbassadorsRes, equipRentalsRes, dealerMarketRes] =
    await Promise.all([
      Promise.resolve()
        .then(() => {
          let q = supabase
            .from('growth_captured_leads')
            .select('id, city, state, vertical, triage_status, email, display_name, organization_name, tool_config');
          if (typeof q.eq === 'function') q = q.eq('vertical', 'casino_vendors');
          if (typeof q.neq === 'function') q = q.neq('triage_status', 'suppressed');
          if (cleanState && typeof q.eq === 'function') q = q.eq('state', cleanState);
          return typeof q.limit === 'function' ? q.limit(50) : q;
        })
        .catch(() => ({ data: [], error: null })),
      Promise.resolve()
        .then(() => {
          let q = supabase
            .from('growth_dealer_ambassadors')
            .select('id, dealer_code, display_name, home_city, home_state');
          if (cleanState && typeof q.eq === 'function') q = q.eq('home_state', cleanState);
          return typeof q.limit === 'function' ? q.limit(50) : q;
        })
        .catch(() => ({ data: [], error: null })),
      Promise.resolve()
        .then(() => {
          let q = supabase
            .from('commander_equipment_rentals')
            .select('id, name, service_area, available');
          if (typeof q.eq === 'function') q = q.eq('available', true);
          return typeof q.limit === 'function' ? q.limit(50) : q;
        })
        .catch(() => ({ data: [], error: null })),
      Promise.resolve()
        .then(() => {
          let q = supabase
            .from('commander_dealer_marketplace')
            .select('id, name, service_area, status, verified');
          if (typeof q.neq === 'function') q = q.neq('status', 'inactive');
          return typeof q.limit === 'function' ? q.limit(50) : q;
        })
        .catch(() => ({ data: [], error: null })),
    ]);

  const capturedVendors = (
    !capturedVendorsRes?.error && Array.isArray(capturedVendorsRes?.data)
      ? capturedVendorsRes.data
      : []
  ).filter((r) => {
    if (!r || r.id === leadRow?.id || r.vertical !== 'casino_vendors' || r.triage_status === 'suppressed') {
      return false;
    }
    if (isSyntheticGrowthRecord(r)) return false;
    if (
      isSyntheticOrInternalLeadContact({
        email: r.email,
        displayName: r.display_name,
        organizationName: r.organization_name,
      })
    ) {
      return false;
    }
    const rowState = normalizeUsStateCode(r.state || r.tool_config?.state);
    if (cleanState) return rowState === cleanState;
    if (cleanCity) {
      return String(r.city || r.tool_config?.city || '').trim().toLowerCase() === cleanCity.toLowerCase();
    }
    return false;
  });

  const equipmentRentals = (
    !equipRentalsRes?.error && Array.isArray(equipRentalsRes?.data) ? equipRentalsRes.data : []
  ).filter(
    (r) =>
      r?.available === true &&
      !isSyntheticGrowthRecord(r) &&
      matchesServiceArea(r?.service_area, { city: cleanCity, state: cleanState })
  );

  const dealerAmbassadors = (
    !dealerAmbassadorsRes?.error && Array.isArray(dealerAmbassadorsRes?.data)
      ? dealerAmbassadorsRes.data
      : []
  ).filter((r) => {
    if (!r || String(r.dealer_code || '').toUpperCase().startsWith('CREATOR-')) return false;
    if (isSyntheticGrowthRecord(r)) return false;
    const rowState = normalizeUsStateCode(r.home_state);
    if (cleanState) return rowState === cleanState;
    if (cleanCity) {
      return String(r.home_city || '').trim().toLowerCase() === cleanCity.toLowerCase();
    }
    return false;
  });

  const dealerMarketplace = (
    !dealerMarketRes?.error && Array.isArray(dealerMarketRes?.data) ? dealerMarketRes.data : []
  ).filter(
    (r) =>
      r?.status !== 'inactive' &&
      !isSyntheticGrowthRecord(r) &&
      matchesServiceArea(r?.service_area, { city: cleanCity, state: cleanState })
  );

  const matchedVendorsCount = capturedVendors.length + equipmentRentals.length;
  const matchedDealersCount = dealerAmbassadors.length + dealerMarketplace.length;
  const totalMatched = matchedVendorsCount + matchedDealersCount;

  // Strictly public provider names & counts only — ZERO private partner emails or phone numbers!
  const matchedVendorNames = [
    ...new Set(
      [
        ...equipmentRentals.map((r) => sanitizeDashes(String(r?.name || '').trim())),
        ...capturedVendors.map((r) =>
          sanitizeDashes(
            String(
              r?.organization_name ||
                r?.tool_config?.cobrandVendorName ||
                r?.display_name ||
                ''
            ).trim()
          )
        ),
      ].filter(Boolean)
    ),
  ].slice(0, 12);

  const matchedDealerNames = [
    ...new Set(
      [
        ...dealerMarketplace.map((r) => sanitizeDashes(String(r?.name || '').trim())),
        ...dealerAmbassadors.map((r) =>
          sanitizeDashes(String(r?.display_name || r?.dealer_code || '').trim())
        ),
      ].filter(Boolean)
    ),
  ].slice(0, 12);

  const vendorRfpMatch = {
    requested: true,
    state: cleanState,
    city: cleanCity,
    matchedVendorsCount,
    matchedDealersCount,
    matchedVendorNames,
    matchedDealerNames,
    checkedAt: nowIso,
  };

  const nextToolConfig = {
    ...existingTc,
    requestVendorRfp: true,
    vendorRfpMatch,
    ...(totalMatched > 0 ? { vendorRfpMatchedAt: nowIso } : {}),
  };

  if (leadRow?.id) {
    try {
      const updatePayload = {
        vendor_rfp_requested: true,
        ...(totalMatched > 0 ? { vendor_rfp_matched_at: nowIso } : {}),
        tool_config: nextToolConfig,
        updated_at: nowIso,
      };
      const upd = supabase
        .from('growth_captured_leads')
        .update(updatePayload)
        .eq('id', leadRow.id)
        .select('id');
      const op = upd && typeof upd.limit === 'function' ? upd.limit(1) : upd;
      await Promise.resolve(op).catch(() => null);
    } catch {
      /* fail-soft RFP stamp */
    }
  }

  const isSynthetic =
    Boolean(existingTc.isSyntheticProbe) ||
    isSyntheticGrowthRecord(leadRow) ||
    isSyntheticOrInternalLeadContact({
      email: leadRow?.email,
      displayName: leadRow?.display_name,
      organizationName: leadRow?.organization_name,
      userId: leadRow?.converted_user_id,
      ownerUserId: OWNER_USER_ID,
    });

  if (!skipOwnerAlert && !isSynthetic && leadRow?.id) {
    await sendInstantOwnerWhaleAlert(
      supabase,
      {
        ...leadRow,
        state: cleanState || leadRow.state || null,
        city: cleanCity || leadRow.city || null,
        tool_config: nextToolConfig,
      },
      {
        reason: 'vendor_rfp',
        fetchImpl,
        notifyFn,
      }
    ).catch(() => null);
  }

  return {
    requested: true,
    state: cleanState,
    city: cleanCity,
    matchedVendorsCount,
    matchedDealersCount,
    matchedVendorNames,
    matchedDealerNames,
  };
}

function buildVerifiedPokerClubClaimPath({ slug, city, state, name }) {
  const params = new URLSearchParams();
  const cleanSlug = typeof slug === 'string' ? slug.trim() : '';
  if (cleanSlug && !/^room-0$/i.test(cleanSlug)) {
    params.set('venue', cleanSlug);
  }
  const cleanCity = typeof city === 'string' ? city.trim() : '';
  const cleanState = typeof state === 'string' ? state.trim().toUpperCase() : '';
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (cleanCity) params.set('city', cleanCity);
  if (cleanState) params.set('state', cleanState);
  if (cleanName) params.set('q', cleanName);
  const qs = params.toString();
  return qs ? `/start/poker-club?${qs}` : '/start/poker-club';
}

export async function synthesizeFirstPartyB2BOpportunities(
  sb,
  {
    limit = 15,
    referenceDate = new Date(),
  } = {}
) {
  const safeLimit = Math.max(1, Math.min(100, Math.round(Number(limit) || 15)));
  if (!sb || typeof sb.from !== 'function') return [];

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const ctNow = getChicagoCalendarParts(refDate);
  const todayIso = ctNow.isoDate;
  const plus30DaysIso = addCalendarDaysIso(todayIso, 30);
  const plus90DaysIso = addCalendarDaysIso(todayIso, 90);

  const [venuesRes, demandRes, seriesRes] = await Promise.all([
    Promise.resolve()
      .then(() =>
        sb
          .from('poker_venues')
          .select(
            'id, name, slug, city, state, poker_tables, venue_type, is_claimed, commander_enabled, is_active, is_suppressed'
          )
          .eq('is_active', true)
          .limit(300)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        sb
          .from('growth_venue_demand')
          .select('venue_slug, venue_name, city, state, player_request_count, last_requested_at')
          .order('player_request_count', { ascending: false })
          .limit(50)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        sb
          .from('poker_series')
          .select(
            'id, series_name, tour, venue_name, city, state, start_date, end_date, event_count, main_event_buyin, total_guaranteed, is_suppressed'
          )
          .gte('start_date', todayIso)
          .lte('start_date', plus90DaysIso)
          .limit(40)
      )
      .catch(() => ({ data: [], error: null })),
  ]);

  const venueRows = !venuesRes?.error && Array.isArray(venuesRes?.data) ? venuesRes.data : [];
  const demandRows = !demandRes?.error && Array.isArray(demandRes?.data) ? demandRes.data : [];
  const seriesRows = !seriesRes?.error && Array.isArray(seriesRes?.data) ? seriesRes.data : [];

  const demandBySlug = new Map();
  const demandByNameLoc = new Map();
  for (const d of demandRows) {
    if (!d || typeof d !== 'object') continue;
    const reqCount = Number(d.player_request_count || 0);
    const cleanSlug = typeof d.venue_slug === 'string' && d.venue_slug.trim() && !/^room-0$/i.test(d.venue_slug.trim())
      ? d.venue_slug.trim().toLowerCase()
      : '';
    if (cleanSlug) {
      const prev = demandBySlug.get(cleanSlug);
      if (!prev || reqCount > Number(prev.player_request_count || 0)) {
        demandBySlug.set(cleanSlug, d);
      }
    }
    const nameLocKey = `${String(d.venue_name || '').trim().toLowerCase()}|${String(d.city || '').trim().toLowerCase()}|${String(d.state || '').trim().toUpperCase()}`;
    if (nameLocKey !== '||') {
      const prevLoc = demandByNameLoc.get(nameLocKey);
      if (!prevLoc || reqCount > Number(prevLoc.player_request_count || 0)) {
        demandByNameLoc.set(nameLocKey, d);
      }
    }
  }

  const venueByName = new Map();
  const venueOpportunities = [];

  for (const v of venueRows) {
    if (!v || typeof v !== 'object') continue;
    const vNameLower = String(v.name || '').trim().toLowerCase();
    if (vNameLower) venueByName.set(vNameLower, v);
    if (v.is_claimed === true || v.commander_enabled === true || v.is_suppressed === true) {
      continue;
    }

    const rawSlug = typeof v.slug === 'string' && v.slug.trim() && !/^room-0$/i.test(v.slug.trim())
      ? v.slug.trim()
      : null;
    const nameLocKey = `${vNameLower}|${String(v.city || '').trim().toLowerCase()}|${String(v.state || '').trim().toUpperCase()}`;
    const demandMatch =
      (rawSlug && demandBySlug.get(rawSlug.toLowerCase())) ||
      demandByNameLoc.get(nameLocKey) ||
      null;

    const playerRequestCount = Math.max(0, Number(demandMatch?.player_request_count || 0));
    const pokerTables = Math.max(0, Number(v.poker_tables || 0));
    const rankScore = playerRequestCount * 14 + pokerTables * 3;
    const opportunityScore = Math.min(99, Math.max(62, Math.round(66 + Math.min(33, rankScore * 0.6))));
    const venueName = sanitizeDashes(String(v.name || 'Poker Room').trim());
    const city = typeof v.city === 'string' && v.city.trim() ? v.city.trim() : null;
    const state = typeof v.state === 'string' && v.state.trim() ? v.state.trim().toUpperCase() : null;
    const locLabel = [city, state].filter(Boolean).join(', ') || 'your market';
    const claimUrl = buildVerifiedPokerClubClaimPath({
      slug: rawSlug,
      city,
      state,
      name: venueName,
    });
    const fullClaimUrl = `${SITE_ORIGIN}${claimUrl}`;
    const demandClause =
      playerRequestCount > 0
        ? `${playerRequestCount} local player${playerRequestCount === 1 ? '' : 's'} on Smarter.Poker requested live waitlist and tournament clock updates for ${venueName}`
        : `${venueName}${pokerTables > 0 ? ` (${pokerTables} poker tables)` : ''} is already listed in the Smarter.Poker live directory for ${locLabel}`;
    const outreachPitch = sanitizeDashes(
      `Hi ${venueName} Floor Team - ${demandClause}. You can claim your verified room profile, publish live waitlist/clock status to local players, and test our iPad/4K TV Club Commander console at no cost here: ${fullClaimUrl}`
    );

    venueOpportunities.push({
      id: `venue:${v.id}`,
      opportunityType: 'unclaimed_venue',
      kind: 'venue',
      vertical: 'poker_clubs',
      source_kind: 'venue_b2b',
      venueId: v.id,
      seriesId: null,
      name: venueName,
      venueName,
      venue_name: venueName,
      seriesName: null,
      series_name: null,
      tour: null,
      slug: rawSlug,
      venue_slug: rawSlug,
      city,
      state,
      pokerTables,
      poker_tables: pokerTables,
      venueType: v.venue_type || null,
      playerRequestCount,
      player_request_count: playerRequestCount,
      demandCount: playerRequestCount,
      lastRequestedAt: demandMatch?.last_requested_at || null,
      startDate: null,
      start_date: null,
      endDate: null,
      eventCount: null,
      mainEventBuyin: null,
      totalGuaranteed: null,
      rankScore,
      opportunityScore,
      whaleScore: opportunityScore,
      claimPath: claimUrl,
      claimUrl,
      fullClaimUrl,
      b2bPitch: outreachPitch,
      outreachPitch,
      pitchCopy: outreachPitch,
    });
  }

  venueOpportunities.sort(
    (a, b) =>
      b.playerRequestCount - a.playerRequestCount ||
      b.pokerTables - a.pokerTables ||
      b.rankScore - a.rankScore
  );

  const seriesOpportunities = [];
  for (const s of seriesRows) {
    if (!s || typeof s !== 'object' || s.is_suppressed === true) continue;
    const seriesName = sanitizeDashes(String(s.series_name || '').trim());
    if (!seriesName) continue;
    const venueName = sanitizeDashes(String(s.venue_name || '').trim()) || null;
    const matchedVenue = venueName ? venueByName.get(venueName.toLowerCase()) || null : null;
    const cleanSlug =
      matchedVenue &&
      typeof matchedVenue.slug === 'string' &&
      matchedVenue.slug.trim() &&
      !/^room-0$/i.test(matchedVenue.slug.trim())
        ? matchedVenue.slug.trim()
        : null;
    const city = (typeof s.city === 'string' && s.city.trim()) || matchedVenue?.city || null;
    const state =
      (typeof s.state === 'string' && s.state.trim().toUpperCase()) ||
      (matchedVenue?.state ? String(matchedVenue.state).trim().toUpperCase() : null);
    const inPrime30To90Window =
      typeof s.start_date === 'string' &&
      s.start_date >= plus30DaysIso &&
      s.start_date <= plus90DaysIso;
    const eventCount = Math.max(0, Number(s.event_count || 0));
    const totalGuaranteed = Math.max(0, Number(s.total_guaranteed || 0));
    const mainEventBuyin = Math.max(0, Number(s.main_event_buyin || 0));
    const opportunityScore = Math.min(
      98,
      Math.round(
        76 +
          (inPrime30To90Window ? 10 : 4) +
          (eventCount >= 10 ? 5 : eventCount >= 3 ? 3 : 0) +
          (totalGuaranteed >= 100000 ? 6 : totalGuaranteed > 0 ? 3 : 0)
      )
    );
    const claimUrl = buildVerifiedPokerClubClaimPath({
      slug: cleanSlug,
      city,
      state,
      name: venueName || seriesName,
    });
    const fullClaimUrl = `${SITE_ORIGIN}${claimUrl}`;
    const seriesWindowText = s.start_date ? ` kicking off ${s.start_date}` : '';
    const gtdText =
      totalGuaranteed > 0 ? ` ($${totalGuaranteed.toLocaleString()} total guaranteed)` : '';
    const outreachPitch = sanitizeDashes(
      `Hi ${venueName || seriesName} Tournament Team - With ${seriesName}${seriesWindowText}${gtdText} coming up, you can activate your verified Smarter.Poker room & series hub with live 4K TV blind clocks, mobile player seat check-ins, and series schedule alerts here: ${fullClaimUrl}`
    );

    seriesOpportunities.push({
      id: `series:${s.id}`,
      opportunityType: 'series',
      kind: 'series',
      vertical: 'poker_clubs',
      source_kind: 'venue_b2b',
      venueId: matchedVenue?.id || null,
      seriesId: s.id,
      name: seriesName,
      venueName,
      venue_name: venueName,
      seriesName,
      series_name: seriesName,
      tour: s.tour || null,
      slug: cleanSlug,
      venue_slug: cleanSlug,
      city,
      state,
      pokerTables: Number(matchedVenue?.poker_tables || 0),
      venueType: matchedVenue?.venue_type || null,
      playerRequestCount: 0,
      player_request_count: 0,
      demandCount: 0,
      lastRequestedAt: null,
      startDate: s.start_date || null,
      start_date: s.start_date || null,
      endDate: s.end_date || null,
      eventCount: eventCount || null,
      mainEventBuyin: mainEventBuyin || null,
      totalGuaranteed: totalGuaranteed || null,
      inPrime30To90Window,
      rankScore: opportunityScore,
      opportunityScore,
      whaleScore: opportunityScore,
      claimPath: claimUrl,
      claimUrl,
      fullClaimUrl,
      b2bPitch: outreachPitch,
      outreachPitch,
      pitchCopy: outreachPitch,
    });
  }

  seriesOpportunities.sort(
    (a, b) =>
      Number(b.inPrime30To90Window) - Number(a.inPrime30To90Window) ||
      b.opportunityScore - a.opportunityScore ||
      String(a.startDate || '').localeCompare(String(b.startDate || ''))
  );

  // Combine top unclaimed venues and top 30-90d tournament series up to `safeLimit`
  const maxSeriesSlice = Math.min(Math.ceil(safeLimit / 3), seriesOpportunities.length);
  const maxVenueSlice = Math.max(0, safeLimit - maxSeriesSlice);
  const combined = [
    ...venueOpportunities.slice(0, maxVenueSlice),
    ...seriesOpportunities.slice(0, maxSeriesSlice),
  ];
  if (combined.length < safeLimit) {
    const usedIds = new Set(combined.map((item) => item.id));
    for (const extra of [...venueOpportunities, ...seriesOpportunities]) {
      if (combined.length >= safeLimit) break;
      if (!usedIds.has(extra.id)) {
        usedIds.add(extra.id);
        combined.push(extra);
      }
    }
  }
  return combined.slice(0, safeLimit);
}

export function computeWhaleSlaEscalations(
  capturedRows = [],
  { nowMs = Date.now(), ownerUserId = OWNER_USER_ID } = {}
) {
  const escalations = [];
  const slaThresholdMs = 24 * 3600 * 1000;

  for (const rawRow of Array.isArray(capturedRows) ? capturedRows : []) {
    if (!rawRow || typeof rawRow !== 'object' || !rawRow.id) continue;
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
        ownerUserId,
      })
    ) {
      continue;
    }

    const projected = rawRow.b2b_domain_tier ? rawRow : projectCapturedLeadRow(rawRow);
    const triageStatus = String(projected.triage_status || 'new').trim().toLowerCase() || 'new';
    if (triageStatus !== 'new') continue;

    const whaleScore = Number(rawRow.whale_score ?? tc.whaleScore ?? projected.whale_score ?? 0);
    const hasDemoRequest = Boolean(tc.demoRequestedAt || projected.demo_requested_at);
    if (!(whaleScore >= 70 || hasDemoRequest)) continue;

    const createdMs = Date.parse(String(rawRow.created_at || ''));
    if (!Number.isFinite(createdMs)) continue;
    const elapsedMs = nowMs - createdMs;
    if (elapsedMs <= slaThresholdMs) continue;

    const hoursWaiting = Math.round((elapsedMs / 3600000) * 10) / 10;
    escalations.push({
      ...projected,
      whale_score: whaleScore,
      hoursWaiting,
    });
  }

  escalations.sort(
    (a, b) =>
      Number(b.whale_score || 0) - Number(a.whale_score || 0) ||
      String(a.created_at || '').localeCompare(String(b.created_at || ''))
  );
  return escalations;
}

export async function sendDirectGrowthLeadFollowup(
  supabase,
  {
    leadId,
    channel,
    message,
    subject = null,
    adminUserId = null,
    fetchImpl = globalThis.fetch,
    now = new Date(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, status: 503, error: 'Database Service Unavailable.' };
  }
  const cleanLeadId = String(leadId || '').trim();
  const cleanChannel = String(channel || '').trim().toLowerCase();
  if (cleanChannel !== 'sms' && cleanChannel !== 'email') {
    return { ok: false, status: 400, error: 'Channel Must Be Either "sms" Or "email".' };
  }
  const cleanMessage = sanitizeDashes(String(message || '').trim());
  if (!cleanMessage) {
    return { ok: false, status: 400, error: 'Follow-Up Message Body Is Required.' };
  }
  if (cleanMessage.length > 1200) {
    return { ok: false, status: 400, error: 'Follow-Up Message Must Not Exceed 1,200 Characters.' };
  }

  const { data: leadRows, error: readErr } = await supabase
    .from('growth_captured_leads')
    .select(
      'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, contact_key, triage_status, tool_config'
    )
    .eq('id', cleanLeadId)
    .limit(1);

  const leadRow = !readErr && Array.isArray(leadRows) ? leadRows[0] || null : null;
  if (readErr || !leadRow) {
    return { ok: false, status: 404, error: 'Captured Lead Not Found.' };
  }

  const cleanEmail =
    typeof leadRow.email === 'string' && leadRow.email.trim().includes('@')
      ? leadRow.email.trim().toLowerCase()
      : null;
  const cleanPhone = leadRow.phone_e164 ? normalizePhoneE164(leadRow.phone_e164) : null;

  if (cleanChannel === 'sms' && !cleanPhone) {
    return { ok: false, status: 400, error: 'This Lead Has No Valid Mobile Phone Number.' };
  }
  if (cleanChannel === 'email' && !cleanEmail) {
    return { ok: false, status: 400, error: 'This Lead Has No Valid Email Address.' };
  }

  const existingTc =
    leadRow.tool_config && typeof leadRow.tool_config === 'object' && !Array.isArray(leadRow.tool_config)
      ? leadRow.tool_config
      : {};
  const isRowSuppressed =
    leadRow.triage_status === 'suppressed' || existingTc.triageStatus === 'suppressed';
  const targetEmailCheck = cleanChannel === 'email' ? cleanEmail : null;
  const targetPhoneCheck = cleanChannel === 'sms' ? cleanPhone : null;

  if (
    isRowSuppressed ||
    (await isContactSuppressed(supabase, targetEmailCheck, targetPhoneCheck))
  ) {
    return {
      ok: false,
      status: 409,
      suppressed: true,
      error: 'Recipient Is Suppressed On The Do-Not-Contact List.',
    };
  }

  const refDate = now instanceof Date ? now : new Date(now);
  const nowIso = refDate.toISOString();
  const followupId = `fu_${refDate.getTime().toString(36)}_${randomBytes(3).toString('hex')}`;
  const cleanSubject =
    cleanChannel === 'email'
      ? sanitizeDashes(
          String(
            subject ||
              `Your Smarter.Poker ${
                (VERTICAL_CONFIG[leadRow.vertical] || VERTICAL_CONFIG.home_games).label
              } Setup${leadRow.table_code ? ` (${leadRow.table_code})` : ''}`
          )
            .trim()
            .slice(0, 180)
        )
      : null;

  if (cleanChannel === 'sms') {
    const twilioSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
    const twilioToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
    const twilioFrom = String(
      process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM_NUMBER || ''
    ).trim();

    if (!twilioSid || !twilioToken || !twilioFrom || typeof fetchImpl !== 'function') {
      return { ok: false, status: 503, error: 'Twilio SMS Transport Is Not Configured.' };
    }

    const guard = await guardSmsSend(supabase, {
      phone: cleanPhone,
      purpose: 'growth-direct-followup',
      callerKey: `admin-followup:${leadRow.id}`,
    });
    if (guard && guard.ok === false) {
      return {
        ok: false,
        status: 429,
        error: guard.reason || 'SMS Safety Rate Guard Held Delivery.',
      };
    }

    const smsBody = /\bstop\b/i.test(cleanMessage)
      ? cleanMessage
      : `${cleanMessage} - Reply STOP to opt out`;
    const form = new URLSearchParams({
      To: cleanPhone,
      From: twilioFrom,
      Body: smsBody,
    });
    const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
    const smsResp = await fetchImpl(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(8000),
      }
    ).catch(() => null);

    if (!smsResp || !smsResp.ok) {
      return { ok: false, status: 502, error: 'Twilio SMS Delivery Failed.' };
    }
  } else {
    const resolvedKey =
      (typeof leadRow.contact_key === 'string' && leadRow.contact_key.trim()) ||
      `email:${cleanEmail}`;
    const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, `email:${cleanEmail}`);
    const paragraphsHtml = cleanMessage
      .split(/\r?\n+/)
      .filter(Boolean)
      .map(
        (line) =>
          `<p style="font-size:15px;line-height:1.6;color:#e2e8f0;margin:0 0 14px;">${escapeHtml(line)}</p>`
      )
      .join('');

    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1e3a5f;">',
      '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">SMARTER.POKER ORGANIZER CONCIERGE</div>',
      `<div style="margin:16px 0 20px;">${paragraphsHtml}</div>`,
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `You are receiving this direct organizer follow-up regarding your Smarter.Poker inquiry${
        leadRow.table_code ? ` (Table ${escapeHtml(leadRow.table_code)})` : ''
      }. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const text = [
      cleanMessage,
      '',
      `One-Click Unsubscribe: ${unsubscribeUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');

    const mailRes = await sendTransactionalEmail({
      to: cleanEmail,
      subject: cleanSubject,
      html,
      text,
      idempotencyKey: `growth-direct-followup-${leadRow.id}-${followupId}`,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      fetchImpl,
    });
    if (!mailRes?.ok) {
      return { ok: false, status: 502, error: 'Transactional Email Delivery Failed.' };
    }
  }

  const prevFollowups = Array.isArray(existingTc.outboundFollowups)
    ? existingTc.outboundFollowups.filter((f) => f && typeof f === 'object')
    : [];
  const followup = {
    id: followupId,
    channel: cleanChannel,
    subject: cleanSubject,
    body: cleanMessage,
    sentAt: nowIso,
    sentBy: adminUserId || 'admin',
  };
  const currentTriage =
    String(leadRow.triage_status || existingTc.triageStatus || 'new').trim().toLowerCase() || 'new';
  const nextTriageStatus = currentTriage === 'new' ? 'contacted' : currentTriage;
  const nextTc = {
    ...existingTc,
    triageStatus: nextTriageStatus,
    outboundFollowups: [...prevFollowups, followup].slice(-25),
  };

  const { data: updatedRows, error: updErr } = await supabase
    .from('growth_captured_leads')
    .update({
      tool_config: nextTc,
      triage_status: nextTriageStatus,
      updated_at: nowIso,
    })
    .eq('id', leadRow.id)
    .select('*')
    .limit(1);

  const updatedRow =
    !updErr && Array.isArray(updatedRows) && updatedRows[0]
      ? updatedRows[0]
      : { ...leadRow, tool_config: nextTc, triage_status: nextTriageStatus, updated_at: nowIso };

  return {
    ok: true,
    status: 200,
    followup,
    triageStatus: nextTriageStatus,
    lead: projectCapturedLeadRow(updatedRow),
  };
}

export function buildClosedLoopRoiLeaderboard(capturedRows = []) {
  const buckets = new Map();
  for (const rawRow of Array.isArray(capturedRows) ? capturedRows : []) {
    if (!rawRow || typeof rawRow !== 'object') continue;
    if (rawRow.tool_config?.mergedIntoLeadId) continue;
    if (rawRow.tool_config?.isSyntheticProbe === true) continue;
    const row = projectCapturedLeadRow(rawRow);
    const dealerOrCreator = String(row.dealer_referral_code || '').toUpperCase();
    const source =
      (typeof row.utm_source === 'string' && row.utm_source.trim().toLowerCase()) ||
      (row.creator_referral_code || dealerOrCreator.startsWith('CREATOR-') ? 'creator_partner' : '') ||
      (dealerOrCreator.startsWith('DEALER-') ? 'dealer_ambassador' : '') ||
      (row.source_ref_code ? 'social_outreach' : '') ||
      (row.parent_table_code ? 'qr_table_viral' : 'organic_direct');
    const vertical = row.vertical || 'home_games';
    const bucketId = `${source}|${vertical}`;
    if (!buckets.has(bucketId)) {
      buckets.set(bucketId, {
        bucketId,
        utmSource: source,
        vertical,
        hostsCount: 0,
        captured: 0,
        step2Unlocked: 0,
        guestScans: 0,
        accountsConverted: 0,
      });
    }
    const b = buckets.get(bucketId);
    b.captured += 1;
    if (Number(row.step_completed) >= 2) b.step2Unlocked += 1;
    if (row.parent_table_code) b.guestScans += 1;
    else b.hostsCount += 1;
    if (row.converted_user_id) b.accountsConverted += 1;
  }

  return [...buckets.values()]
    .map((b) => {
      const cfg = VERTICAL_CONFIG[b.vertical] || VERTICAL_CONFIG.home_games;
      const vertLabel = cfg.label || b.vertical;
      const step2RatePct =
        b.captured > 0 ? Number(((b.step2Unlocked / b.captured) * 100).toFixed(1)) : 0;
      const conversionRatePct =
        b.captured > 0 ? Number(((b.accountsConverted / b.captured) * 100).toFixed(1)) : 0;
      const kFactor = b.hostsCount > 0 ? Number((b.guestScans / b.hostsCount).toFixed(2)) : 0;
      return {
        source: `${b.utmSource} (${vertLabel})`,
        utmSource: b.utmSource,
        vertical: b.vertical,
        label: `${b.utmSource} - ${vertLabel}`,
        step1Captures: b.captured,
        step2Enriched: b.step2Unlocked,
        convertedUsers: b.accountsConverted,
        step2RatePct,
        conversionRatePct,
        captured: b.captured,
        step2Unlocked: b.step2Unlocked,
        guestScans: b.guestScans,
        kFactor,
        accountsConverted: b.accountsConverted,
      };
    })
    .sort(
      (a, b) =>
        b.accountsConverted - a.accountsConverted ||
        b.step2Unlocked - a.step2Unlocked ||
        b.captured - a.captured
    );
}

export async function runMorningLeadOutreachPlaybook(
  supabase,
  {
    dry = false,
    dryRun = false,
    force = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'Database Service Unavailable' };
  }

  const isDry = Boolean(dry || dryRun);
  const playbookStartedMs = Date.now();
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  if (!isDry && !force && !isWithinMorningPlaybookWindowCt(refDate)) {
    return {
      ok: true,
      dry: false,
      dryRun: false,
      heldQuietHours: true,
      playbookSent: false,
      reason: 'held_quiet_hours',
    };
  }

  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();
  const ctNow = getChicagoCalendarParts(refDate);
  const todayIso = ctNow.isoDate;
  const plus60Iso = addCalendarDaysIso(todayIso, 60);
  const since24hIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const ownerContact = await resolveOwnerAlertContact(supabase);

  const [
    whalesRes,
    draftsRes,
    renewalsRes,
    roiRowsRes,
    cap24Res,
    rec24Res,
    supTotalRes,
    soc24Res,
    dmFail24Res,
    creatorsTotalRes,
    harvesterHealthRes,
    b2bOpportunities,
    unifiedB2BPipeline,
    autonomousScorecard,
  ] = await Promise.all([
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select(
            'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, converted_user_id, dealer_referral_code, triage_status, whale_score, tool_config, created_at'
          )
          .is('parent_table_code', null)
          // in-list: bounded 2 actionable whale triage statuses
          .in('triage_status', ['new', 'vip_starred'])
          .order('whale_score', { ascending: false })
          .limit(80)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_social_leads')
          .select(
            'id, ref_code, vertical, platform, author_handle, post_url, raw_text, created_at, whale_score, quote_problem, quote_wish, prebuilt_asset_path, admin_notes, morning_playbook_included_at'
          )
          .eq('status', 'found')
          .neq('platform', 'app_store')
          .neq('platform', 'google_play')
          .is('morning_playbook_included_at', null)
          .order('whale_score', { ascending: false })
          .limit(30)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_social_leads')
          .select('id, author_handle, platform, vertical, city, state, event_month, next_anniversary_remind_at, whale_score, post_url, status, admin_notes')
          .gte('next_anniversary_remind_at', todayIso)
          .lte('next_anniversary_remind_at', plus60Iso)
          // in-list: bounded 3 actionable outreach statuses
          .in('status', ['found', 'messaged', 'clicked'])
          .order('whale_score', { ascending: false })
          .limit(10)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select(
            'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, step_completed, parent_table_code, converted_user_id, utm_source, source_ref_code, dealer_referral_code, triage_status, whale_score, tool_config, created_at'
          )
          .order('created_at', { ascending: false })
          .limit(500)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', since24hIso)
      )
      .catch(() => ({ count: 0, error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select('id', { count: 'exact', head: true })
          .gte('receipt_sent_at', since24hIso)
      )
      .catch(() => ({ count: 0, error: null })),
    Promise.resolve()
      .then(() =>
        supabase.from('growth_suppressions').select('id', { count: 'exact', head: true })
      )
      .catch(() => ({ count: 0, error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_social_leads')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', since24hIso)
      )
      .catch(() => ({ count: 0, error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_comment_dm_receipts')
          .select('comment_id', { count: 'exact', head: true })
          .eq('dm_status', 'failed')
          .gte('created_at', since24hIso)
      )
      .catch(() => ({ count: 0, error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_dealer_ambassadors')
          .select('id', { count: 'exact', head: true })
          .like('dealer_code', 'CREATOR-%')
      )
      .catch(() => ({ count: 0, error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('cron_health_log')
          .select('cron_name, last_run_at, last_status, last_duration_ms, error_message, metadata')
          .eq('cron_name', 'growth-lead-harvester')
          .limit(1)
      )
      .catch(() => ({ data: [], error: null })),
    synthesizeFirstPartyB2BOpportunities(supabase, { limit: 8, referenceDate: refDate }).catch(
      () => []
    ),
    loadUnifiedFirstPartyB2BPipeline(supabase, { limitPerTable: 20 }).catch(() => ({
      commanderLeads: [],
      onboardingLeads: [],
      dealerMarketplace: [],
      equipmentRentals: [],
      homeGroups: [],
      activeVendorRfps: [],
      counts: {},
      totalCount: 0,
    })),
    summarizeAutonomousOutreachWindow(supabase, {
      sinceIso: since24hIso,
      referenceDate: refDate,
    }).catch(() => ({
      sinceIso: since24hIso,
      websitesCrawled: 0,
      emailsExtracted: 0,
      autoEmailsSent: 0,
      verifiedHumanClicks: 0,
      demoSessionsLaunched: 0,
      inboundReplies: 0,
    })),
  ]);

  const topWhales = (!whalesRes?.error && Array.isArray(whalesRes?.data) ? whalesRes.data : [])
    .filter((raw) => !isCapturedLeadFilteredFromOwnerAlert(raw, ownerContact))
    .map((raw) => ({ raw, projected: projectCapturedLeadRow(raw) }))
    .filter(
      ({ raw, projected }) =>
        ['new', 'vip_starred'].includes(projected.triage_status) &&
        isCapturedLeadEligibleForDigestOrPlaybook(projected, raw, nowMs)
    )
    .map(({ projected }) => projected)
    .sort((a, b) => Number(b.whale_score || 0) - Number(a.whale_score || 0))
    .slice(0, 10);

  const socialUrgencyRank = (proj, rawRow) => {
    const rawNotes = `${String(proj?.admin_notes || '')} ${String(rawRow?.admin_notes || '')}`;
    if (proj?.urgency_tier === 'urgent_tonight' || /\[URGENT-TONIGHT\]/i.test(rawNotes)) return 2;
    if (proj?.urgency_tier === 'this_weekend' || /\[THIS-WEEKEND\]/i.test(rawNotes)) return 1;
    return 0;
  };

  const socialDrafts = (!draftsRes?.error && Array.isArray(draftsRes?.data) ? draftsRes.data : [])
    .filter((raw) => !isSocialLeadFilteredFromOwnerAlert(raw))
    .map((raw) => ({ raw, projected: projectSocialLeadRow(raw) }))
    .filter(
      ({ raw, projected }) =>
        !projected.morning_playbook_included_at &&
        isSocialLeadEligibleForDigestOrPlaybook(projected, raw, nowMs)
    )
    .sort(
      (a, b) =>
        socialUrgencyRank(b.projected, b.raw) - socialUrgencyRank(a.projected, a.raw) ||
        Number(b.projected.whale_score || 0) - Number(a.projected.whale_score || 0)
    )
    .slice(0, 10);

  const urgentTonightCount = socialDrafts.filter(
    ({ projected, raw }) => socialUrgencyRank(projected, raw) === 2
  ).length;

  const charityRenewals = (!renewalsRes?.error && Array.isArray(renewalsRes?.data) ? renewalsRes.data : [])
    .filter((c) => !isSocialLeadFilteredFromOwnerAlert(c))
    .map((c) => ({ raw: c, projected: projectSocialLeadRow(c) }))
    .filter(({ projected }) => {
      if (projected.platform === 'app_store' || projected.platform === 'google_play') return false;
      if (['suppressed', 'contacted', 'converted'].includes(projected.triage_status)) return false;
      if (projected.triage_snoozed_until) {
        const snoozeMs = Date.parse(String(projected.triage_snoozed_until));
        if (Number.isFinite(snoozeMs) && snoozeMs > nowMs) return false;
      }
      return true;
    })
    .map(({ raw }) => raw);
  const rawRoiRows = !roiRowsRes?.error && Array.isArray(roiRowsRes?.data) ? roiRowsRes.data : [];
  const roiLeaderboard = buildClosedLoopRoiLeaderboard(rawRoiRows).slice(0, 10);

  // Dedupe whale + roi captured rows for >24h Whale SLA Escalation detection
  const slaPoolById = new Map();
  for (const r of [
    ...(!whalesRes?.error && Array.isArray(whalesRes?.data) ? whalesRes.data : []),
    ...rawRoiRows,
  ]) {
    if (r?.id && !slaPoolById.has(r.id)) slaPoolById.set(r.id, r);
  }
  const slaEscalations = computeWhaleSlaEscalations([...slaPoolById.values()], {
    nowMs,
    ownerUserId: OWNER_USER_ID,
  });
  const topSlaEscalations = slaEscalations.slice(0, 5);

  const harvesterHealthRow =
    !harvesterHealthRes?.error && Array.isArray(harvesterHealthRes?.data)
      ? harvesterHealthRes.data[0] || null
      : null;
  const harvesterSourceTelemetry =
    harvesterHealthRow?.metadata?.sourceTelemetry &&
    typeof harvesterHealthRow.metadata.sourceTelemetry === 'object'
      ? harvesterHealthRow.metadata.sourceTelemetry
      : null;

  const capturedLast24h = Number(cap24Res?.count || 0);
  const receiptsDeliveredLast24h = Number(rec24Res?.count || 0);
  const suppressionsTotal = Number(supTotalRes?.count || 0);
  const socialHarvestedLast24h = Number(soc24Res?.count || 0);
  const dmFailuresLast24h = Number(dmFail24Res?.count || 0);
  const creatorPartnersTotal = Number(creatorsTotalRes?.count || 0);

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
    slaOverdueCount: slaEscalations.length,
  };

  const topPlaybookCandidate = topWhales[0] || b2bOpportunities[0] || null;
  const topProspectOrganization = topPlaybookCandidate
    ? sanitizeDashes(
        topPlaybookCandidate.organization_name ||
          topPlaybookCandidate.matched_venue_name ||
          topPlaybookCandidate.name ||
          topPlaybookCandidate.display_name ||
          topPlaybookCandidate.table_code ||
          'Top Prospect'
      )
    : null;
  const topProspectJaqkDemoUrl = topPlaybookCandidate
    ? buildPersonalizedProspectJaqkUrl(topPlaybookCandidate, SITE_ORIGIN)
    : null;

  if (isDry) {
    return {
      ok: true,
      dry: true,
      dryRun: true,
      playbookSent: false,
      topWhalesCount: topWhales.length,
      slaOverdueCount: slaEscalations.length,
      slaEscalations: topSlaEscalations,
      b2bOpportunitiesCount: b2bOpportunities.length,
      b2bOpportunities,
      unifiedB2BPipeline,
      harvesterSourceTelemetry,
      socialDraftsCount: socialDrafts.length,
      urgentTonightCount,
      charityRenewalsCount: charityRenewals.length,
      roiLeaderboard,
      pipelineHealth,
      autonomousScorecard,
      topProspectOrganization,
      topProspectJaqkDemoUrl,
    };
  }

  const playbookCrmPath = `/admin/growth-leads?tab=${topWhales.length > 0 ? 'captured' : 'outreach'}`;
  const crmUrl = buildPublicUrl(playbookCrmPath);
  const anniversaryCrmUrl = buildPublicUrl('/admin/growth-leads?tab=outreach&anniversary=1');
  const notifyRes = await deliverOwnerNotification(
    supabase,
    {
      userId: OWNER_USER_ID,
      type: 'system',
      title: `Morning Lead Playbook: ${topWhales.length} Priority Organizers${
        slaEscalations.length > 0 ? ` (${slaEscalations.length} >24h SLA Overdue)` : ''
      }`,
      body: `SLA Overdue: ${slaEscalations.length} | 24h Captures: ${pipelineHealth.capturedLast24h} | Harvested: ${pipelineHealth.socialHarvestedLast24h} | B2B Targets: ${b2bOpportunities.length}.`,
      url: playbookCrmPath,
      tag: `growth-morning-playbook-${todayIso}`,
      data: {
        source: 'growth-morning-playbook',
        topWhalesCount: topWhales.length,
        slaOverdueCount: slaEscalations.length,
        capturedLast24h: pipelineHealth.capturedLast24h,
        topProspectOrganization,
        topProspectJaqkDemoUrl,
      },
    },
    notifyFn
  );

  let emailSent = false;

  if (
    ownerContact.email &&
    !(await isContactSuppressed(supabase, ownerContact.email, null))
  ) {
    const slaHtml = topSlaEscalations.length
      ? [
          '<div style="background:#1f0a12;border:1px solid #f43f5e;padding:12px 14px;margin-bottom:16px;">',
          `<div style="font-size:13px;font-weight:900;color:#fda4af;margin-bottom:8px;">OVERDUE &gt;24H WHALE SLA ESCALATIONS (${slaEscalations.length} Total Uncontacted)</div>`,
          ...topSlaEscalations.map((s) => {
            const leadCrmUrl = buildPublicUrl(
              `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(s.id))}`
            );
            const label = sanitizeDashes(
              s.organization_name || s.display_name || s.table_code || 'Organizer'
            );
            return `<div style="font-size:12px;color:#ffe4e6;padding:4px 0;border-bottom:1px solid #4c0519;"><strong>${escapeHtml(label)}</strong> (Score ${Number(s.whale_score || 70)} | Waiting ${s.hoursWaiting}h) <a href="${escapeHtml(leadCrmUrl)}" style="color:#38bdf8;font-weight:700;margin-left:8px;">Respond Now</a></div>`;
          }),
          '</div>',
        ].join('')
      : '';

    const harvesterSummaryHtml = harvesterSourceTelemetry
      ? [
          '<div style="background:#081121;border:1px solid #1e293b;padding:10px 14px;margin-bottom:16px;font-size:12px;color:#cbd5e1;">',
          '<div style="font-weight:800;color:#38bdf8;margin-bottom:4px;">Harvester Source Health Summary</div>',
          Object.entries(harvesterSourceTelemetry)
            .map(
              ([srcKey, m]) =>
                `<span style="display:inline-block;margin-right:12px;"><strong>${escapeHtml(srcKey)}</strong>: ${escapeHtml(String(m?.status || 'ok'))} (${Number(m?.accepted || 0)}/${Number(m?.fetched || 0)})</span>`
            )
            .join(''),
          '</div>',
        ].join('')
      : '<div style="background:#081121;border:1px solid #1e293b;padding:10px 14px;margin-bottom:16px;font-size:12px;color:#94a3b8;"><strong>Harvester Source Health Summary:</strong> Awaiting first telemetry snapshot.</div>';

    const b2bHtml = b2bOpportunities.length
      ? b2bOpportunities
          .slice(0, 6)
          .map(
            (b) =>
              `<div style="background:#081121;border:1px solid #1e293b;padding:10px 14px;margin-bottom:8px;font-size:12px;color:#cbd5e1;"><div style="font-weight:800;color:#f8fafc;">[${escapeHtml(b.kind === 'series' ? '30-90d Series' : 'Unclaimed Room')}] ${escapeHtml(b.name)} (${escapeHtml([b.city, b.state].filter(Boolean).join(', ') || 'US')})</div><div style="margin:4px 0;">${escapeHtml(b.outreachPitch)}</div><a href="${escapeHtml(b.fullClaimUrl)}" style="color:#5cc8fb;font-weight:700;">Open Pre-Filled Claim Link</a></div>`
          )
          .join('')
      : '<div style="font-size:12px;color:#94a3b8;">No First-Party B2B Venue Or Series Opportunities Found.</div>';

    const ubCounts = unifiedB2BPipeline?.counts || {};
    const activeRfpsList = Array.isArray(unifiedB2BPipeline?.activeVendorRfps)
      ? unifiedB2BPipeline.activeVendorRfps
      : [];
    const unifiedB2BHtml = [
      '<div style="background:#081121;border:1px solid #1e3a5f;padding:10px 14px;margin-bottom:12px;font-size:12px;color:#cbd5e1;">',
      `<div style="font-weight:800;color:#38bdf8;margin-bottom:4px;">Unified First-Party B2B &amp; Marketplace Summary (${Number(
        unifiedB2BPipeline?.totalCount || 0
      )} Active)</div>`,
      `<div>Commander Leads: <strong>${Number(ubCounts.commanderLeads || 0)}</strong> | Onboarding Rooms: <strong>${Number(
        ubCounts.onboardingLeads || 0
      )}</strong> | Active Vendor RFPs: <strong>${Number(
        ubCounts.activeVendorRfps || 0
      )}</strong> | Equipment Rentals: <strong>${Number(
        ubCounts.equipmentRentals || 0
      )}</strong> | Dealers: <strong>${Number(
        ubCounts.dealerMarketplace || 0
      )}</strong> | Home Groups: <strong>${Number(ubCounts.homeGroups || 0)}</strong></div>`,
      ...activeRfpsList.slice(0, 5).map((rfp) => {
        const rfpCrmUrl = buildPublicUrl(
          `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(rfp.id))}`
        );
        const rfpLabel = sanitizeDashes(
          rfp.organization_name || rfp.display_name || rfp.table_code || 'Organizer RFP'
        );
        const rfpLoc = sanitizeDashes([rfp.city, rfp.state].filter(Boolean).join(', ') || 'US');
        const matchObj = rfp.tool_config?.vendorRfpMatch;
        const matchBadge = matchObj
          ? `${Number(matchObj.matchedVendorsCount || 0)}V / ${Number(
              matchObj.matchedDealersCount || 0
            )}D Matched`
          : rfp.vendor_rfp_matched_at
            ? 'Matched'
            : 'Pending Match';
        return `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #1e293b;"><strong>[RFP] ${escapeHtml(
          rfpLabel
        )}</strong> (${escapeHtml(rfpLoc)} | ${escapeHtml(
          matchBadge
        )}) <a href="${escapeHtml(
          rfpCrmUrl
        )}" style="color:#5cc8fb;font-weight:700;margin-left:8px;">Open RFP</a></div>`;
      }),
      '</div>',
    ].join('');

    const whalesHtml = topWhales.length
      ? topWhales
          .map((w, idx) => {
            const triage = buildOwnerTriageActionUrls('captured', w.id);
            const leadCrmUrl = buildPublicUrl(
              `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(w.id))}`
            );
            const name = sanitizeDashes(
              w.organization_name || w.matched_venue_name || w.display_name || w.table_code || 'Organizer'
            );
            return [
              '<div style="background:#081121;border:1px solid #1e3a5f;padding:12px 14px;margin-bottom:8px;">',
              `<div style="font-size:14px;font-weight:800;color:#f8fafc;">#${idx + 1} ${escapeHtml(name)} (Score ${Number(w.whale_score || 70)} | ${escapeHtml(w.vertical)})</div>`,
              `<div style="font-size:12px;color:#cbd5e1;margin:4px 0 8px;">${escapeHtml([w.email, w.phone_e164, w.city, w.state].filter(Boolean).join(' | '))}</div>`,
              `<a href="${escapeHtml(leadCrmUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Open Lead</a>`,
              `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#5cc8fb;font-size:12px;font-weight:700;margin-right:10px;">Mark Contacted</a>`,
              `<a href="${escapeHtml(triage.vipStarredUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Star VIP</a>`,
              `<a href="${escapeHtml(triage.snooze7dUrl)}" style="color:#cbd5e1;font-size:12px;margin-right:10px;">Snooze 7d</a>`,
              `<a href="${escapeHtml(triage.suppressUrl)}" style="color:#f87171;font-size:12px;">Suppress</a>`,
              '</div>',
            ].join('');
          })
          .join('')
      : '<p style="font-size:13px;color:#94a3b8;">Zero Uncontacted Whale Organizers Pending Right Now.</p>';

    const draftsHtml = socialDrafts.length
      ? socialDrafts
          .map(({ projected: d, raw }) => {
            const triage = buildOwnerTriageActionUrls('social', d.id);
            const draft = sanitizeDashes(d.approval_draft_text || buildGovernanceSafeSocialDraft(d));
            const uRank = socialUrgencyRank(d, raw);
            const urgencyBadgeHtml =
              uRank === 2
                ? '<span style="display:inline-block;padding:2px 8px;margin-right:8px;background:#38bdf8;color:#060d1a;font-size:11px;font-weight:900;">[URGENT-TONIGHT]</span>'
                : uRank === 1
                  ? '<span style="display:inline-block;padding:2px 8px;margin-right:8px;background:#1d4ed8;color:#f8fafc;font-size:11px;font-weight:800;">[THIS-WEEKEND]</span>'
                  : '';
            return [
              '<div style="background:#081121;border:1px solid #1e293b;padding:12px 14px;margin-bottom:8px;">',
              `<div style="font-size:13px;font-weight:800;color:#f8fafc;">${urgencyBadgeHtml}@${escapeHtml(d.author_handle)} (${escapeHtml(d.platform)} | Score ${Number(d.whale_score || 60)})</div>`,
              `<div style="font-size:12px;color:#cbd5e1;margin:6px 0;">${escapeHtml(draft)}</div>`,
              `<a href="${escapeHtml(d.post_url)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Open Thread</a>`,
              `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#5cc8fb;font-size:12px;margin-right:10px;">Mark Contacted</a>`,
              `<a href="${escapeHtml(triage.suppressUrl)}" style="color:#f87171;font-size:12px;">Suppress</a>`,
              '</div>',
            ].join('');
          })
          .join('')
      : '<p style="font-size:13px;color:#94a3b8;">No New Unreviewed Social Drafts Since Yesterday.</p>';

    const roiHtml = roiLeaderboard.length
      ? roiLeaderboard
          .slice(0, 6)
          .map(
            (r) =>
              `<div style="font-size:12px;color:#cbd5e1;padding:4px 0;border-bottom:1px solid #1e293b;"><strong>${escapeHtml(r.utmSource)} (${escapeHtml(r.vertical)})</strong>: ${r.captured} Captured | ${r.step2Unlocked} Step-2 | K=${r.kFactor} | ${r.accountsConverted} Signed Up</div>`
          )
          .join('')
      : '<div style="font-size:12px;color:#94a3b8;">No Attribution Rows Yet.</div>';

    const renewalsHtml = charityRenewals.length
      ? [
          ...charityRenewals.slice(0, 6).map((c) => {
            const triage = buildOwnerTriageActionUrls('social', c.id);
            const postHref = sanitizeHttpUrl(c.post_url, 500);
            return [
              '<div style="font-size:12px;color:#cbd5e1;padding:6px 0;border-bottom:1px solid #1e293b;">',
              `<strong>@${escapeHtml(c.author_handle)}</strong> (${escapeHtml(c.city || 'US')}) - Due ${escapeHtml(String(c.next_anniversary_remind_at || ''))} `,
              postHref
                ? `<a href="${escapeHtml(postHref)}" style="color:#38bdf8;font-weight:700;margin-left:8px;">Open Thread</a>`
                : '',
              `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#5cc8fb;font-weight:700;margin-left:8px;">Mark Contacted</a>`,
              '</div>',
            ].join('');
          }),
          `<div style="margin-top:8px;font-size:12px;"><a href="${escapeHtml(anniversaryCrmUrl)}" style="color:#38bdf8;font-weight:700;">Open 60-Day Anniversary Renewal Queue</a></div>`,
        ].join('')
      : `<div style="font-size:12px;color:#94a3b8;">No Upcoming 60-Day Charity Renewals Due Today. <a href="${escapeHtml(anniversaryCrmUrl)}" style="color:#38bdf8;">View Anniversary Queue</a></div>`;

    const subject = `Morning Poker Lead Playbook (${todayIso}) - Smarter.Poker`;
    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:26px 22px;max-width:650px;margin:0 auto;border:1px solid #1d4ed8;">',
      '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">DAILY MORNING GROWTH OUTREACH PLAYBOOK</div>',
      `<h1 style="font-size:21px;margin:10px 0 14px;color:#f8fafc;">Top Whale Organizers, Disclosure Drafts &amp; ROI Health</h1>`,
      slaHtml,
      '<div style="background:#081121;border:1px solid #1e3a5f;padding:12px 14px;margin-bottom:12px;font-size:13px;color:#cbd5e1;">',
      `<strong>24h Pipeline Watchdog:</strong> ${pipelineHealth.capturedLast24h} Captures | ${pipelineHealth.receiptsDeliveredLast24h} Receipts Sent | ${pipelineHealth.socialHarvestedLast24h} Public Threads Harvested | ${pipelineHealth.dmFailuresLast24h} DM Failures | ${pipelineHealth.creatorPartnersTotal} Creator Partners | ${pipelineHealth.suppressionsTotal} Suppressions`,
      '</div>',
      '<div style="background:#081121;border:1px solid #1e3a5f;padding:10px 14px;margin-bottom:12px;font-size:12px;color:#cbd5e1;">',
      '<div style="font-weight:800;color:#38bdf8;margin-bottom:4px;">24h Autonomous Outreach Machine Scorecard</div>',
      `<div>Sites Crawled: <strong>${Number(autonomousScorecard.websitesCrawled || 0)}</strong> | Emails Extracted: <strong>${Number(autonomousScorecard.emailsExtracted || 0)}</strong> | Auto-Emails Sent: <strong>${Number(autonomousScorecard.autoEmailsSent || 0)}</strong> | Verified Human Clicks: <strong>${Number(autonomousScorecard.verifiedHumanClicks || 0)}</strong> | Club JAQK Launches: <strong>${Number(autonomousScorecard.demoSessionsLaunched || 0)}</strong> | Inbound Replies: <strong>${Number(autonomousScorecard.inboundReplies || 0)}</strong></div>`,
      '</div>',
      harvesterSummaryHtml,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Top-10 Uncontacted Whale Organizers</h2>${whalesHtml}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Unified B2B Pipeline &amp; Active Vendor RFPs</h2>${unifiedB2BHtml}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">First-Party B2B Venue &amp; Series Opportunities</h2>${b2bHtml}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Governance-Safe Public Outreach Drafts</h2>${draftsHtml}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">60-Day Charity Pre-Season Renewal Queue</h2>${renewalsHtml}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Closed-Loop Source To Account ROI Leaderboard</h2>${roiHtml}`,
      `<p style="margin:18px 0;"><a href="${escapeHtml(crmUrl)}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#f8fafc;font-weight:700;font-size:14px;text-decoration:none;">Open Growth Leads CRM</a></p>`,
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `Daily Morning Growth Outreach Playbook. <a href="${escapeHtml(crmUrl)}" style="color:#38bdf8;">Manage In Growth Leads CRM</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const harvesterTextLine = harvesterSourceTelemetry
      ? `Harvester Source Health: ${Object.entries(harvesterSourceTelemetry)
          .map(([k, m]) => `${k}=${m?.status || 'ok'}(${Number(m?.accepted || 0)}/${Number(m?.fetched || 0)})`)
          .join(' | ')}`
      : 'Harvester Source Health: Awaiting telemetry snapshot';

    const text = [
      `SMARTER.POKER MORNING LEAD PLAYBOOK (${todayIso})`,
      `Overdue >24h Whale SLA Escalations: ${slaEscalations.length}`,
      ...topSlaEscalations.map((s) =>
        sanitizeDashes(
          `  * [SLA ${s.hoursWaiting}h] ${s.organization_name || s.display_name || s.table_code} (Score ${s.whale_score || 70})`
        )
      ),
      `24h Watchdog: ${pipelineHealth.capturedLast24h} Captures | ${pipelineHealth.receiptsDeliveredLast24h} Receipts | ${pipelineHealth.socialHarvestedLast24h} Harvested | ${pipelineHealth.dmFailuresLast24h} DM Failures`,
      `24h Autonomous Outreach Machine: ${Number(autonomousScorecard.websitesCrawled || 0)} Sites Crawled | ${Number(autonomousScorecard.emailsExtracted || 0)} Emails Extracted | ${Number(autonomousScorecard.autoEmailsSent || 0)} Auto-Sent | ${Number(autonomousScorecard.verifiedHumanClicks || 0)} Verified Clicks | ${Number(autonomousScorecard.demoSessionsLaunched || 0)} JAQK Demo Launches | ${Number(autonomousScorecard.inboundReplies || 0)} Replies`,
      harvesterTextLine,
      '',
      'TOP UNCONTACTED WHALE ORGANIZERS:',
      ...(topWhales.length
        ? topWhales.map((w, idx) =>
            sanitizeDashes(
              `${idx + 1}. ${w.organization_name || w.display_name || w.table_code} (${w.vertical}, Score ${w.whale_score || 70})`
            )
          )
        : ['None pending']),
      '',
      'FIRST-PARTY B2B VENUE & SERIES OPPORTUNITIES:',
      ...(b2bOpportunities.length
        ? b2bOpportunities
            .slice(0, 6)
            .map((b, idx) => `${idx + 1}. ${b.name} -> ${b.fullClaimUrl}`)
        : ['None pending']),
      '',
      `UNIFIED B2B & ACTIVE VENDOR RFP PIPELINE (${Number(unifiedB2BPipeline?.totalCount || 0)} Active):`,
      `Commander Leads: ${Number(ubCounts.commanderLeads || 0)} | Onboarding: ${Number(
        ubCounts.onboardingLeads || 0
      )} | Active Vendor RFPs: ${Number(ubCounts.activeVendorRfps || 0)} | Rentals: ${Number(
        ubCounts.equipmentRentals || 0
      )} | Dealers: ${Number(ubCounts.dealerMarketplace || 0)} | Home Groups: ${Number(
        ubCounts.homeGroups || 0
      )}`,
      ...(activeRfpsList.length
        ? activeRfpsList.slice(0, 5).map((rfp, idx) =>
            sanitizeDashes(
              `  RFP ${idx + 1}. ${rfp.organization_name || rfp.display_name || rfp.table_code} (${
                [rfp.city, rfp.state].filter(Boolean).join(', ') || 'US'
              })`
            )
          )
        : ['  No active vendor RFPs pending']),
      '',
      `Anniversary Renewal Queue: ${anniversaryCrmUrl}`,
      `Manage In Growth Leads CRM: ${crmUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');

    const mailRes = await sendTransactionalEmail({
      to: ownerContact.email,
      subject,
      html,
      text,
      idempotencyKey: `growth-morning-playbook-${todayIso}${force ? `-${nowMs}` : ''}`,
      fetchImpl,
    });
    emailSent = Boolean(mailRes?.ok);
  }

  const canMarkIncluded = emailSent === true || (!ownerContact.email && Boolean(notifyRes?.ok));
  if (canMarkIncluded) {
    for (const { raw } of socialDrafts) {
      const nextNotes = serializeSocialLeadMeta(raw.admin_notes, {
        morningPlaybookIncludedAt: nowIso,
      });
      const { data: mUpd, error: mErr } = await supabase
        .from('growth_social_leads')
        .update({
          morning_playbook_included_at: nowIso,
          admin_notes: nextNotes,
          updated_at: nowIso,
        })
        .eq('id', raw.id)
        .select('id');
      if (mErr) void mUpd;
    }
  }

  try {
    const q = supabase.from('cron_health_log');
    if (q && typeof q.upsert === 'function') {
      const recordedIso = new Date().toISOString();
      const elapsedDurationMs = Math.max(0, Date.now() - playbookStartedMs);
      const ups = q.upsert(
        {
          cron_name: 'growth-morning-playbook',
          last_run_at: recordedIso,
          last_status: 'success',
          last_duration_ms: elapsedDurationMs,
          error_message: null,
          metadata: {
            recordedAt: recordedIso,
            durationMs: elapsedDurationMs,
            topWhalesCount: topWhales.length,
            slaOverdueCount: slaEscalations.length,
            b2bOpportunitiesCount: b2bOpportunities.length,
            unifiedB2BTotalCount: Number(unifiedB2BPipeline?.totalCount || 0),
            socialDraftsCount: socialDrafts.length,
            playbookSent: Boolean(emailSent || notifyRes?.ok),
          },
        },
        { onConflict: 'cron_name' }
      );
      const op = ups && typeof ups.select === 'function' ? ups.select('cron_name') : ups;
      await Promise.resolve(op).catch(() => null);
    }
  } catch {
    /* fail-open telemetry write */
  }

  const watchdog = await runGrowthPipelineWatchdog(supabase, {
    dryRun: isDry,
    referenceDate: refDate,
    fetchImpl,
    notifyFn,
    skipDnsNetworkCheck: isDry,
  }).catch(() => null);

  return {
    ok: true,
    dry: false,
    dryRun: false,
    playbookSent: Boolean(emailSent || notifyRes?.ok),
    emailSent,
    bellOk: Boolean(notifyRes?.ok),
    topWhalesCount: topWhales.length,
    slaOverdueCount: slaEscalations.length,
    slaEscalations: topSlaEscalations,
    b2bOpportunitiesCount: b2bOpportunities.length,
    b2bOpportunities,
    unifiedB2BPipeline,
    harvesterSourceTelemetry,
    socialDraftsCount: socialDrafts.length,
    urgentTonightCount,
    charityRenewalsCount: charityRenewals.length,
    roiLeaderboard,
    pipelineHealth,
    autonomousScorecard,
    topProspectOrganization,
    topProspectJaqkDemoUrl,
    watchdog,
  };
}

export const runMorningGrowthOutreachPlaybook = runMorningLeadOutreachPlaybook;

export async function broadcastTableWebPush(supabase, tableCode, payload = {}) {
  const cleanCode = String(tableCode || '').trim().toUpperCase();
  if (!supabase || typeof supabase.from !== 'function' || !cleanCode || !isPushConfigured()) {
    return { ok: false, sent: 0, deactivated: 0, skipped: true };
  }

  try {
    const { data: subs, error: subsErr } = await supabase
      .from('growth_table_push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('table_code', cleanCode)
      .eq('is_active', true)
      .limit(200);

    if (subsErr || !Array.isArray(subs) || subs.length === 0) {
      return { ok: true, sent: 0, deactivated: 0 };
    }

    let sent = 0;
    let deactivated = 0;
    const nowIso = new Date().toISOString();

    for (let i = 0; i < subs.length; i += 20) {
      const batch = subs.slice(i, i + 20);
      const results = await Promise.all(
        batch.map(async (sub) => {
          const pushRes = await sendWebPush(
            {
              endpoint: sub.endpoint,
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
            {
              title: payload.title || `Table ${cleanCode} Update`,
              body: payload.body || 'Open Your Live Pocket Blind Clock For Table Updates.',
              url: payload.url || `/table-scan/${encodeURIComponent(cleanCode)}`,
              tag: payload.tag || `growth-table-${cleanCode}`,
              data: { tableCode: cleanCode, ...(payload.data || {}) },
            },
            { ttl: 3600, timeoutMs: 5000 }
          );
          if (pushRes?.ok) return { sent: 1, expiredId: null };
          if (pushRes?.expired && sub.id) return { sent: 0, expiredId: sub.id };
          return { sent: 0, expiredId: null };
        })
      );

      for (const r of results) {
        sent += r.sent;
        if (r.expiredId) {
          const { data: deactRow, error: deactErr } = await supabase
            .from('growth_table_push_subscriptions')
            .update({ is_active: false, updated_at: nowIso })
            .eq('id', r.expiredId)
            .select('id');
          if (!deactErr && Array.isArray(deactRow) && deactRow.length > 0) {
            deactivated += 1;
          }
        }
      }
    }

    return { ok: true, sent, deactivated };
  } catch {
    return { ok: false, sent: 0, deactivated: 0 };
  }
}

async function sendRollCallMessage(supabase, row, { fetchImpl = globalThis.fetch } = {}) {
  const cleanEmail = typeof row.email === 'string' && row.email.trim() ? row.email.trim().toLowerCase() : null;
  const cleanPhone = typeof row.phone_e164 === 'string' && row.phone_e164.trim() ? row.phone_e164.trim() : null;
  if (!cleanEmail && !cleanPhone) return { emailSent: false, smsSent: false };

  if (await isContactSuppressed(supabase, cleanEmail, cleanPhone)) {
    return { emailSent: false, smsSent: false, suppressed: true };
  }

  const targetCode = String(row.parent_table_code || row.table_code || '').trim().toUpperCase();
  if (!targetCode) return { emailSent: false, smsSent: false };

  const fallbackKey = cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`;
  const resolvedKey =
    (typeof row.contact_key === 'string' && row.contact_key.trim()) || fallbackKey;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, fallbackKey);
  const rsvpToken = issueRollCallRsvpToken({ leadId: row.id, tableCode: targetCode });
  const rtSuffix = rsvpToken ? `&rt=${encodeURIComponent(rsvpToken)}` : '';
  const confirmUrl = buildPublicUrl(`/table-scan/${encodeURIComponent(targetCode)}?rsvp=confirmed${rtSuffix}`);
  const declineUrl = buildPublicUrl(`/table-scan/${encodeURIComponent(targetCode)}?rsvp=declined${rtSuffix}`);
  const eventTitle = sanitizeDashes(String(row.organization_name || 'Upcoming Poker Game').trim().slice(0, 120));
  const playerName = row.display_name && String(row.display_name).trim()
    ? sanitizeDashes(String(row.display_name).trim().slice(0, 80))
    : 'Player';

  let emailSent = false;
  let smsSent = false;

  if (cleanEmail) {
    const subject = `24-Hour Seat Roll-Call: ${eventTitle} (${targetCode}) - Smarter.Poker`;
    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
      '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">24-HOUR SEAT ROLL-CALL</div>',
      `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">${escapeHtml(eventTitle)} (${escapeHtml(targetCode)})</h1>`,
      `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(playerName)}, your confirmed seat for ${escapeHtml(String(row.event_date || 'tomorrow'))} is coming up. Confirm in one tap below, or release your seat so the next waitlisted player can step in.</p>`,
      '<div style="margin:0 0 20px;">',
      `<a href="${escapeHtml(confirmUrl)}" style="display:inline-block;padding:11px 18px;margin:0 10px 10px 0;background:#38bdf8;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Confirm My Seat</a>`,
      `<a href="${escapeHtml(declineUrl)}" style="display:inline-block;padding:11px 18px;margin:0 0 10px 0;background:#081121;border:1px solid #38bdf8;color:#f8fafc;font-weight:700;font-size:14px;text-decoration:none;">Release Seat To Waitlist</a>`,
      '</div>',
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `You are receiving this seat roll-call because you registered for table ${escapeHtml(targetCode)} on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const text = [
      'SMARTER.POKER 24-HOUR SEAT ROLL-CALL',
      `${eventTitle} (Table ${targetCode})`,
      '',
      `Hi ${playerName}, your confirmed seat for ${row.event_date || 'tomorrow'} is coming up:`,
      `- Confirm My Seat: ${confirmUrl}`,
      `- Release Seat To Waitlist: ${declineUrl}`,
      '',
      `One-Click Unsubscribe: ${unsubscribeUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');

    const mailRes = await sendTransactionalEmail({
      to: cleanEmail,
      subject,
      html,
      text,
      idempotencyKey: `growth-rollcall-${row.id}-${row.event_date || 'next'}`,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      fetchImpl,
    });
    emailSent = Boolean(mailRes?.ok);
  }

  const twilioSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = String(process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM_NUMBER || '').trim();

  if (
    cleanPhone &&
    row.sms_opt_in === true &&
    twilioSid &&
    twilioToken &&
    twilioFrom &&
    typeof fetchImpl === 'function' &&
    inSendHours(null, new Date())
  ) {
    const guard = await guardSmsSend(supabase, {
      phone: cleanPhone,
      purpose: 'growth-rollcall',
      callerKey: `cron-rollcall:${row.id}`,
    });
    if (guard && guard.ok === true) {
      const smsBody = `Smarter.Poker Roll-Call (${targetCode}): Confirm seat ${confirmUrl} or release to waitlist ${declineUrl} - Reply STOP to opt out`;
      const form = new URLSearchParams({ To: cleanPhone, From: twilioFrom, Body: smsBody });
      const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const smsResp = await fetchImpl(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(8000),
        }
      ).catch(() => null);
      smsSent = Boolean(smsResp && smsResp.ok);
    }
  }

  return { emailSent, smsSent };
}

async function sendHostRecapMessage(supabase, host, { fetchImpl = globalThis.fetch } = {}) {
  // A business the scraper found never asked for this.
  if (isScrapedColdLead(host)) return { emailSent: false, smsSent: false, suppressed: true };
  const cleanEmail = typeof host.email === 'string' && host.email.trim() ? host.email.trim().toLowerCase() : null;
  const cleanPhone = typeof host.phone_e164 === 'string' && host.phone_e164.trim() ? host.phone_e164.trim() : null;
  if (!cleanEmail && !cleanPhone) return { emailSent: false, smsSent: false };

  if (await isContactSuppressed(supabase, cleanEmail, cleanPhone)) {
    return { emailSent: false, smsSent: false, suppressed: true };
  }

  const code = String(host.table_code || '').trim().toUpperCase();
  if (!code) return { emailSent: false, smsSent: false };

  const projected = projectCapturedLeadRow(host);
  const cfg = VERTICAL_CONFIG[projected.vertical] || VERTICAL_CONFIG.home_games;
  const hostFallbackKey = cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`;
  const resolvedKey =
    (typeof host.contact_key === 'string' && host.contact_key.trim()) || hostFallbackKey;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, hostFallbackKey);

  let clockRow = null;
  try {
    const { data: cRows, error: cErr } = await supabase
      .from('growth_live_clocks')
      .select('event_title, podium_winners, total_entrants')
      .eq('table_code', code)
      .limit(1);
    const cData = Array.isArray(cRows) ? cRows[0] : cRows;
    if (!cErr && cData) clockRow = cData;
  } catch {
    /* best-effort clock hydration for podium card URL */
  }

  const podiumUrlObj = new URL('/api/og/podium-card', SITE_ORIGIN);
  podiumUrlObj.searchParams.set('code', code);
  const resolvedTitle = sanitizeDashes(
    String(clockRow?.event_title || host.organization_name || '').trim()
  ).slice(0, 80);
  if (resolvedTitle) podiumUrlObj.searchParams.set('title', resolvedTitle);

  const pw = clockRow?.podium_winners;
  let firstWinner = '';
  let secondWinner = '';
  let thirdWinner = '';
  if (Array.isArray(pw)) {
    const pickName = (entry) =>
      typeof entry === 'string'
        ? entry.trim()
        : String(
            entry?.display_name || entry?.displayName || entry?.playerName || entry?.name || ''
          ).trim();
    firstWinner = pickName(pw[0]);
    secondWinner = pickName(pw[1]);
    thirdWinner = pickName(pw[2]);
  } else if (pw && typeof pw === 'object') {
    firstWinner = String(pw.first || pw['1'] || '').trim();
    secondWinner = String(pw.second || pw['2'] || '').trim();
    thirdWinner = String(pw.third || pw['3'] || '').trim();
  }
  if (firstWinner) podiumUrlObj.searchParams.set('first', sanitizeDashes(firstWinner).slice(0, 60));
  if (secondWinner) podiumUrlObj.searchParams.set('second', sanitizeDashes(secondWinner).slice(0, 60));
  if (thirdWinner) podiumUrlObj.searchParams.set('third', sanitizeDashes(thirdWinner).slice(0, 60));
  const entrantsNum = Number(clockRow?.total_entrants || host.expected_players || 0);
  if (Number.isFinite(entrantsNum) && entrantsNum > 0) {
    podiumUrlObj.searchParams.set('players', String(Math.round(entrantsNum)));
  }

  const podiumCardUrl = podiumUrlObj.href;
  const publicRecapUrl = buildPublicUrl(`/recap/${encodeURIComponent(code)}`);
  const rolloverToken = issueHostRolloverToken({ leadId: host.id, tableCode: code });
  const oneTapRolloverUrl = rolloverToken
    ? buildPublicUrl(`/recap/${encodeURIComponent(code)}?advance=1&ht=${encodeURIComponent(rolloverToken)}`)
    : buildPublicUrl(`${cfg.startPath}?rebook=${encodeURIComponent(code)}`);
  const leagueUrl = buildPublicUrl(`/league/${encodeURIComponent(code)}`);
  const rebookUrl = buildPublicUrl(`${cfg.startPath}?rebook=${encodeURIComponent(code)}`);
  const poweredUrl = buildPoweredByOrganizerUrl({ surface: 'recap_email', vertical: projected.vertical, code });

  const hostName = host.display_name && String(host.display_name).trim()
    ? sanitizeDashes(String(host.display_name).trim().slice(0, 80))
    : 'Host';
  const eventTitle = sanitizeDashes(
    String(clockRow?.event_title || host.organization_name || 'Your Poker Night').trim().slice(0, 120)
  );
  const subject = `Game Night Recap & 1-Click Next Roster (${code}) - Smarter.Poker`;

  let emailSent = false;
  let smsSent = false;

  if (cleanEmail) {
    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
      '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">HOST POST-GAME RECAP</div>',
      `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">${escapeHtml(eventTitle)} (${escapeHtml(code)})</h1>`,
      `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(hostName)}, share last night's public recap and podium card with your group chat, check updated season standings, or advance next week's game and blast roll-call in one tap.</p>`,
      '<div style="margin:0 0 18px;">',
      `<a href="${escapeHtml(oneTapRolloverUrl)}" style="display:inline-block;padding:12px 18px;margin:0 10px 10px 0;background:#38bdf8;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Schedule Next Week&#39;s Game &amp; Blast Roll-Call</a>`,
      `<a href="${escapeHtml(publicRecapUrl)}" style="display:inline-block;padding:12px 18px;margin:0 0 10px 0;background:#1d4ed8;color:#f8fafc;font-weight:700;font-size:14px;text-decoration:none;">Open Public Night Recap</a>`,
      '</div>',
      '<div style="background:#081121;border:1px solid #1e3a5f;padding:16px;margin-bottom:18px;">',
      `<p style="margin:0 0 12px;font-size:14px;"><strong>1. Schedule Next Week&#39;s Game &amp; Blast Roll-Call:</strong><br><a href="${escapeHtml(oneTapRolloverUrl)}" style="color:#5cc8fb;font-weight:700;">${escapeHtml(oneTapRolloverUrl)}</a></p>`,
      `<p style="margin:0 0 12px;font-size:14px;"><strong>2. Public Game Night Recap Page:</strong><br><a href="${escapeHtml(publicRecapUrl)}" style="color:#38bdf8;">${escapeHtml(publicRecapUrl)}</a></p>`,
      `<p style="margin:0 0 12px;font-size:14px;"><strong>3. Season Points Leaderboard:</strong><br><a href="${escapeHtml(leagueUrl)}" style="color:#38bdf8;">${escapeHtml(leagueUrl)}</a></p>`,
      `<p style="margin:0 0 12px;font-size:14px;"><strong>4. Shareable Podium Brag Card:</strong><br><a href="${escapeHtml(podiumCardUrl)}" style="color:#38bdf8;">${escapeHtml(podiumCardUrl)}</a></p>`,
      `<p style="margin:0;font-size:14px;"><strong>5. Customize Organizer Preset:</strong><br><a href="${escapeHtml(rebookUrl)}" style="color:#38bdf8;">${escapeHtml(rebookUrl)}</a></p>`,
      '</div>',
      `<p style="font-size:13px;color:#94a3b8;margin:0 0 14px;">Know another host or bar organizer? <a href="${escapeHtml(poweredUrl)}" style="color:#38bdf8;">Share Free Smarter.Poker Host Tools</a></p>`,
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `You are receiving this host recap because you created table ${escapeHtml(code)} on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const text = [
      'SMARTER.POKER HOST POST-GAME RECAP',
      `${eventTitle} (Table ${code})`,
      '',
      `Hi ${hostName}, here are your post-game links:`,
      `- Schedule Next Week's Game & Blast Roll-Call: ${oneTapRolloverUrl}`,
      `- Public Game Night Recap: ${publicRecapUrl}`,
      `- Season Points Leaderboard: ${leagueUrl}`,
      `- Shareable Podium Brag Card: ${podiumCardUrl}`,
      `- Customize Organizer Preset: ${rebookUrl}`,
      '',
      `One-Click Unsubscribe: ${unsubscribeUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');

    const mailRes = await sendTransactionalEmail({
      to: cleanEmail,
      subject,
      html,
      text,
      idempotencyKey: `growth-recap-${host.id}-${host.event_date || 'recap'}`,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      fetchImpl,
    });
    emailSent = Boolean(mailRes?.ok);
  }

  const twilioSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = String(process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM_NUMBER || '').trim();

  if (
    cleanPhone &&
    host.sms_opt_in === true &&
    twilioSid &&
    twilioToken &&
    twilioFrom &&
    typeof fetchImpl === 'function' &&
    inSendHours(null, new Date())
  ) {
    const guard = await guardSmsSend(supabase, {
      phone: cleanPhone,
      purpose: 'growth-host-recap',
      callerKey: `cron-host-recap:${host.id}`,
    });
    if (guard && guard.ok === true) {
      const smsBody = sanitizeDashes(
        `Smarter.Poker Recap (${code}): View results ${publicRecapUrl} | Schedule Next Week's Game & Blast Roll-Call: ${oneTapRolloverUrl} - Reply STOP to opt out`
      ).slice(0, 320);
      const form = new URLSearchParams({ To: cleanPhone, From: twilioFrom, Body: smsBody });
      const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const smsResp = await fetchImpl(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(8000),
        }
      ).catch(() => null);
      smsSent = Boolean(smsResp && smsResp.ok);
    }
  }

  return { emailSent, smsSent, recapUrl: publicRecapUrl, rolloverUrl: oneTapRolloverUrl };
}

async function sendStep1NurtureDripMessage(supabase, lead, dayStage, { fetchImpl = globalThis.fetch } = {}) {
  // A business the scraper found never asked for this.
  if (isScrapedColdLead(lead)) return { emailSent: false, smsSent: false, suppressed: true };
  const cleanEmail = typeof lead.email === 'string' && lead.email.trim() ? lead.email.trim().toLowerCase() : null;
  if (!cleanEmail) return { emailSent: false };

  if (await isContactSuppressed(supabase, cleanEmail, lead.phone_e164)) {
    return { emailSent: false, suppressed: true };
  }

  const code = String(lead.table_code || '').trim().toUpperCase();
  if (!code) return { emailSent: false };

  const projected = projectCapturedLeadRow(lead);
  const cfg = VERTICAL_CONFIG[projected.vertical] || VERTICAL_CONFIG.home_games;
  const resolvedKey =
    (typeof lead.contact_key === 'string' && lead.contact_key.trim()) || `email:${cleanEmail}`;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, `email:${cleanEmail}`);
  const resumeUrl = buildPublicUrl(`${cfg.startPath}?code=${encodeURIComponent(code)}`);
  const claimAccountUrl = buildPublicUrl(
    `/auth/signup?table=${encodeURIComponent(code)}&utm_source=growth_lifecycle&utm_medium=email&utm_content=${encodeURIComponent(code)}`
  );
  const name = lead.display_name && String(lead.display_name).trim()
    ? sanitizeDashes(String(lead.display_name).trim().slice(0, 80))
    : 'Organizer';

  const isDay7 = dayStage === 7;
  const subject = isDay7
    ? `Keep Your Saved Poker Table & Season Standings Forever (${code}) - Smarter.Poker`
    : `Finish Your Saved ${cfg.label} QR Table Setup (${code}) - Smarter.Poker`;

  const introCopy = isDay7
    ? `Hi ${escapeHtml(name)}, your saved table code ${escapeHtml(code)} is ready whenever your next poker night runs. Claim a free Smarter.Poker organizer account in one tap to lock in lifetime season leaderboards, recurring rosters, and multi-device blind clock sync.`
    : `Hi ${escapeHtml(name)}, you saved your Step-1 ${escapeHtml(cfg.label)} preset (${escapeHtml(code)}) on Smarter.Poker. Finish Step 2 in 30 seconds to customize your game date, seat cap, and printable QR table-tent card.`;

  const html = [
    '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
    `<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">${isDay7 ? 'LIFETIME ORGANIZER ACCOUNT UNLOCK' : 'SAVED TABLE SETUP REMINDER'}</div>`,
    `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">Your Table Code: ${escapeHtml(code)}</h1>`,
    `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">${introCopy}</p>`,
    '<div style="margin:0 0 20px;">',
    `<a href="${escapeHtml(resumeUrl)}" style="display:inline-block;padding:11px 18px;margin:0 10px 10px 0;background:#1d4ed8;color:#f8fafc;font-weight:800;font-size:14px;text-decoration:none;">Open My Saved Table Setup</a>`,
    `<a href="${escapeHtml(claimAccountUrl)}" style="display:inline-block;padding:11px 18px;margin:0 0 10px 0;background:#081121;border:1px solid #38bdf8;color:#f8fafc;font-weight:700;font-size:14px;text-decoration:none;">Claim Free Smarter.Poker Account</a>`,
    '</div>',
    '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
    `You are receiving this saved-setup follow-up because you created table ${escapeHtml(code)} on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
    '</p>',
    '</div>',
  ].join('');

  const text = [
    isDay7 ? 'SMARTER.POKER LIFETIME ORGANIZER UNLOCK' : 'SMARTER.POKER SAVED TABLE SETUP',
    `Table Code: ${code}`,
    '',
    `- Open Saved Table Setup: ${resumeUrl}`,
    `- Claim Free Smarter.Poker Account: ${claimAccountUrl}`,
    '',
    `One-Click Unsubscribe: ${unsubscribeUrl}`,
    FOOTER_POSTAL_LINE,
  ].join('\n');

  const mailRes = await sendTransactionalEmail({
    to: cleanEmail,
    subject,
    html,
    text,
    idempotencyKey: `growth-nurture-d${dayStage}-${lead.id}`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    fetchImpl,
  });
  return { emailSent: Boolean(mailRes?.ok) };
}

async function sendGuestRecapMessage(supabase, guest, { fetchImpl = globalThis.fetch } = {}) {
  const cleanEmail = typeof guest.email === 'string' && guest.email.trim() ? guest.email.trim().toLowerCase() : null;
  if (!cleanEmail) return { emailSent: false };

  if (await isContactSuppressed(supabase, cleanEmail, guest.phone_e164)) {
    return { emailSent: false, suppressed: true };
  }

  const parentCode = String(guest.parent_table_code || guest.table_code || '').trim().toUpperCase();
  if (!parentCode) return { emailSent: false };

  const resolvedKey =
    (typeof guest.contact_key === 'string' && guest.contact_key.trim()) || `email:${cleanEmail}`;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, `email:${cleanEmail}`);
  const leagueUrl = buildPublicUrl(`/league/${encodeURIComponent(parentCode)}`);
  const signupUrl = buildPublicUrl(
    `/auth/signup?table=${encodeURIComponent(parentCode)}&utm_source=growth_lifecycle&utm_medium=email&utm_content=${encodeURIComponent(parentCode)}`
  );
  const playerName = guest.display_name && String(guest.display_name).trim()
    ? sanitizeDashes(String(guest.display_name).trim().slice(0, 80))
    : 'Player';

  const subject = `Table ${parentCode} Results & Claim Your Lifetime Poker Stats - Smarter.Poker`;
  const html = [
    '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
    '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">PLAYER RESULTS &amp; SEASON STANDINGS</div>',
    `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">Table ${escapeHtml(parentCode)} Post-Game Standings</h1>`,
    `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(playerName)}, thanks for checking in at table ${escapeHtml(parentCode)}. View updated league standings and claim your free Smarter.Poker player profile to track lifetime tournament results, bounties, and bankroll sessions.</p>`,
    '<div style="margin:0 0 20px;">',
    `<a href="${escapeHtml(leagueUrl)}" style="display:inline-block;padding:11px 18px;margin:0 10px 10px 0;background:#1d4ed8;color:#f8fafc;font-weight:800;font-size:14px;text-decoration:none;">View League Standings</a>`,
    `<a href="${escapeHtml(signupUrl)}" style="display:inline-block;padding:11px 18px;margin:0 0 10px 0;background:#38bdf8;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Claim Lifetime Player Stats</a>`,
    '</div>',
    '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
    `You are receiving this post-game receipt because you checked in at table ${escapeHtml(parentCode)} on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
    '</p>',
    '</div>',
  ].join('');

  const text = [
    'SMARTER.POKER PLAYER POST-GAME RECEIPT',
    `Table ${parentCode} Results & Lifetime Stats`,
    '',
    `Hi ${playerName}, view standings and claim your lifetime stats:`,
    `- View League Standings: ${leagueUrl}`,
    `- Claim Lifetime Player Stats: ${signupUrl}`,
    '',
    `One-Click Unsubscribe: ${unsubscribeUrl}`,
    FOOTER_POSTAL_LINE,
  ].join('\n');

  const mailRes = await sendTransactionalEmail({
    to: cleanEmail,
    subject,
    html,
    text,
    idempotencyKey: `growth-guest-recap-${guest.id}-${parentCode}`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    fetchImpl,
  });

  return { emailSent: Boolean(mailRes?.ok) };
}

async function sendStep1AbandonedRecoveryNudge(
  supabase,
  lead,
  { fetchImpl = globalThis.fetch, refDate = new Date() } = {}
) {
  // A business the scraper found never asked for this.
  if (isScrapedColdLead(lead)) return { emailSent: false, smsSent: false, suppressed: true };
  const cleanEmail =
    typeof lead.email === 'string' && lead.email.trim().includes('@')
      ? lead.email.trim().toLowerCase()
      : null;
  const cleanPhone =
    typeof lead.phone_e164 === 'string' && lead.phone_e164.trim()
      ? normalizePhoneE164(lead.phone_e164)
      : null;
  if (!cleanEmail && !cleanPhone) return { emailSent: false, smsSent: false };

  if (await isContactSuppressed(supabase, cleanEmail, cleanPhone)) {
    return { emailSent: false, smsSent: false, suppressed: true };
  }

  const code = String(lead.table_code || '').trim().toUpperCase();
  if (!code) return { emailSent: false, smsSent: false };

  const projected = projectCapturedLeadRow(lead);
  const cfg = VERTICAL_CONFIG[projected.vertical] || VERTICAL_CONFIG.home_games;
  const recFallbackKey = cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`;
  const resolvedKey =
    (typeof lead.contact_key === 'string' && lead.contact_key.trim()) || recFallbackKey;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, recFallbackKey);
  const resumeUrl = buildPublicUrl(`${cfg.startPath}?code=${encodeURIComponent(code)}`);
  const name =
    lead.display_name && String(lead.display_name).trim()
      ? sanitizeDashes(String(lead.display_name).trim().slice(0, 80))
      : 'Organizer';

  let emailSent = false;
  let smsSent = false;

  if (cleanEmail) {
    const subject = sanitizeDashes(
      `Resume Your Saved ${cfg.label} Setup (${code}) - Smarter.Poker`
    );
    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
      '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">ONE-TIME SAVED SETUP RECOVERY</div>',
      `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">Finish Step 2 For Table ${escapeHtml(code)}</h1>`,
      `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(name)}, your Step-1 ${escapeHtml(cfg.label)} preset (${escapeHtml(code)}) is saved and waiting. Add your game date and seat cap in 30 seconds to activate your printable QR table-tent and automated 24-hour player roll-calls.</p>`,
      '<div style="margin:0 0 20px;">',
      `<a href="${escapeHtml(resumeUrl)}" style="display:inline-block;padding:12px 18px;background:#38bdf8;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Resume My ${escapeHtml(cfg.label)} Setup</a>`,
      '</div>',
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `One-time recovery reminder for saved table ${escapeHtml(code)}. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const text = [
      'SMARTER.POKER ONE-TIME SAVED SETUP RECOVERY',
      `Finish Step 2 For Table ${code}`,
      '',
      `Hi ${name}, resume your saved ${cfg.label} setup here:`,
      resumeUrl,
      '',
      `One-Click Unsubscribe: ${unsubscribeUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');

    const mailRes = await sendTransactionalEmail({
      to: cleanEmail,
      subject,
      html,
      text,
      idempotencyKey: `growth-step1-recovery-${lead.id}`,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      fetchImpl,
    });
    emailSent = Boolean(mailRes?.ok);
  }

  const twilioSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = String(
    process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM_NUMBER || ''
  ).trim();

  if (
    cleanPhone &&
    lead.sms_opt_in === true &&
    twilioSid &&
    twilioToken &&
    twilioFrom &&
    typeof fetchImpl === 'function' &&
    inSendHours(null, refDate)
  ) {
    const guard = await guardSmsSend(supabase, {
      phone: cleanPhone,
      purpose: 'growth-step1-recovery',
      callerKey: `step1-recovery:${lead.id}`,
    });
    if (guard && guard.ok === true) {
      const smsBody = sanitizeDashes(
        `Smarter.Poker (${code}): Finish your saved ${cfg.label} game date & QR setup in 30s: ${resumeUrl} - Reply STOP to opt out`
      ).slice(0, 300);
      const form = new URLSearchParams({ To: cleanPhone, From: twilioFrom, Body: smsBody });
      const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const smsResp = await fetchImpl(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(8000),
        }
      ).catch(() => null);
      smsSent = Boolean(smsResp && smsResp.ok);
    }
  }

  return { emailSent, smsSent };
}

export async function notifyTableRainoutRescuePlayers(
  supabase,
  {
    tableCode,
    eventTitle = 'Poker Night',
    clubArenaRescueUrl,
    rescueAnnouncedAt,
    fetchImpl = globalThis.fetch,
  } = {}
) {
  const cleanCode = String(tableCode || '').trim().toUpperCase();
  if (!supabase || typeof supabase.from !== 'function' || !cleanCode || !clubArenaRescueUrl) {
    return { notifiedPlayersCount: 0, pushSentCount: 0, emailsSentCount: 0, smsSentCount: 0 };
  }

  if (await isTableRosterQuarantined(supabase, cleanCode)) {
    return {
      notifiedPlayersCount: 0,
      pushSentCount: 0,
      emailsSentCount: 0,
      smsSentCount: 0,
      quarantined: true,
    };
  }

  const pushRes = await broadcastTableWebPush(supabase, cleanCode, {
    title: `${sanitizeDashes(eventTitle)} Moved Online (${cleanCode})`,
    body: 'Tap To Join Your Private Club Arena Rainout Rescue Table Now.',
    url: clubArenaRescueUrl,
    tag: `rainout-rescue-${cleanCode}`,
    data: {
      tableCode: cleanCode,
      clubArenaRescueUrl,
      rescueAnnouncedAt,
    },
  }).catch(() => ({ sent: 0 }));

  const pushSentCount = Math.max(0, Number(pushRes?.sent || 0));

  let activePushSubsCount = 0;
  if (pushSentCount === 0) {
    try {
      const { data: subRows, error: subErr } = await supabase
        .from('growth_table_push_subscriptions')
        .select('id')
        .eq('table_code', cleanCode)
        .eq('is_active', true)
        .limit(100);
      if (!subErr && Array.isArray(subRows)) {
        activePushSubsCount = subRows.length;
      }
    } catch {
      /* best-effort push sub count */
    }
  }

  let confirmedPlayers = [];
  try {
    const { data: playerRows, error: plErr } = await supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, email, phone_e164, sms_opt_in, online_opt_in, contact_key, display_name, organization_name, converted_user_id, triage_status, roster_quarantined_at, tool_config'
      )
      .eq('parent_table_code', cleanCode)
      .eq('seat_status', 'confirmed')
      .limit(100);
    if (!plErr && Array.isArray(playerRows)) {
      confirmedPlayers = playerRows;
    }
  } catch {
    confirmedPlayers = [];
  }

  let emailsSentCount = 0;
  let smsSentCount = 0;
  let eligibleConfirmedNotified = 0;
  const nowDate = new Date();
  const twilioSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = String(
    process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM_NUMBER || ''
  ).trim();

  for (const player of confirmedPlayers.slice(0, 60)) {
    if (
      !player ||
      player.triage_status === 'suppressed' ||
      player.roster_quarantined_at ||
      player.tool_config?.isSyntheticProbe
    ) {
      continue;
    }
    const cleanEmail =
      typeof player.email === 'string' && player.email.trim().includes('@')
        ? player.email.trim().toLowerCase()
        : null;
    const cleanPhone = player.phone_e164 ? normalizePhoneE164(player.phone_e164) : null;
    if (!cleanEmail && !cleanPhone) continue;
    if (
      isSyntheticOrInternalLeadContact({
        email: cleanEmail,
        displayName: player.display_name,
        organizationName: player.organization_name,
        userId: player.converted_user_id,
        ownerUserId: OWNER_USER_ID,
      })
    ) {
      continue;
    }
    if (await isContactSuppressed(supabase, cleanEmail, cleanPhone)) continue;

    let playerReached = false;
    const playerFallbackKey = cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`;
    const resolvedKey =
      (typeof player.contact_key === 'string' && player.contact_key.trim()) ||
      playerFallbackKey;
    const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, playerFallbackKey);
    const playerName =
      player.display_name && String(player.display_name).trim()
        ? sanitizeDashes(String(player.display_name).trim().slice(0, 80))
        : 'Player';
    const cleanTitle = sanitizeDashes(String(eventTitle || `Table ${cleanCode}`).slice(0, 120));

    if (cleanEmail && player.online_opt_in !== false) {
      const subject = `Table ${cleanCode} Moved Online: Join Club Arena Rescue Table - Smarter.Poker`;
      const html = [
        '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
        '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">LIVE RAINOUT RESCUE ALERT</div>',
        `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">${escapeHtml(cleanTitle)} Is Moving Online</h1>`,
        `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(playerName)}, your host just opened a private Club Arena online rescue table for tonight&#39;s game (${escapeHtml(cleanCode)}). Tap below to take your seat immediately.</p>`,
        `<div style="margin:0 0 20px;"><a href="${escapeHtml(clubArenaRescueUrl)}" style="display:inline-block;padding:12px 18px;background:#38bdf8;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Join Private Online Rescue Table</a></div>`,
        '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
        `Sent to confirmed players at table ${escapeHtml(cleanCode)}. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
        '</p>',
        '</div>',
      ].join('');
      const text = [
        `LIVE RAINOUT RESCUE ALERT (${cleanCode})`,
        `${cleanTitle} Is Moving Online`,
        `Join your private Club Arena table: ${clubArenaRescueUrl}`,
        '',
        `One-Click Unsubscribe: ${unsubscribeUrl}`,
        FOOTER_POSTAL_LINE,
      ].join('\n');

      const mailRes = await sendTransactionalEmail({
        to: cleanEmail,
        subject,
        html,
        text,
        idempotencyKey: `rainout-rescue-${cleanCode}-${player.id}-${String(rescueAnnouncedAt || '').slice(0, 16)}`,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
        fetchImpl,
      });
      if (mailRes?.ok) {
        emailsSentCount += 1;
        playerReached = true;
      }
    }

    if (
      cleanPhone &&
      player.sms_opt_in === true &&
      twilioSid &&
      twilioToken &&
      twilioFrom &&
      typeof fetchImpl === 'function' &&
      inSendHours(null, nowDate)
    ) {
      const guard = await guardSmsSend(supabase, {
        phone: cleanPhone,
        purpose: 'growth-rainout-rescue',
        callerKey: `rainout:${cleanCode}:${player.id}`,
      });
      if (guard && guard.ok === true) {
        const smsBody = sanitizeDashes(
          `Smarter.Poker (${cleanCode}): Tonight's game moved online! Join your host's private Club Arena table: ${clubArenaRescueUrl} - Reply STOP to opt out`
        ).slice(0, 300);
        const form = new URLSearchParams({ To: cleanPhone, From: twilioFrom, Body: smsBody });
        const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const smsResp = await fetchImpl(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${basicAuth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
            signal: AbortSignal.timeout(8000),
          }
        ).catch(() => null);
        if (smsResp && smsResp.ok) {
          smsSentCount += 1;
          playerReached = true;
        }
      }
    }

    if (playerReached || (!process.env.RESEND_API_KEY && !twilioSid)) {
      eligibleConfirmedNotified += 1;
    }
  }

  const notifiedPlayersCount = Math.max(pushSentCount, activePushSubsCount) + eligibleConfirmedNotified;
  return {
    notifiedPlayersCount,
    pushSentCount,
    emailsSentCount,
    smsSentCount,
  };
}

export async function dispatchRolloverRollCallBlast(
  supabase,
  {
    tableCode,
    eventTitle = 'Upcoming Poker Night',
    nextEventDate,
    sendMessages = true,
    fetchImpl = globalThis.fetch,
  } = {}
) {
  const cleanCode = String(tableCode || '').trim().toUpperCase();
  if (!supabase || typeof supabase.from !== 'function' || !cleanCode || !nextEventDate) {
    return { rollCallsQueued: 0, emailsSent: 0, smsSent: 0 };
  }

  const hostTableQuarantined = await isTableRosterQuarantined(supabase, cleanCode);
  const effectiveSendMessages = sendMessages && !hostTableQuarantined;

  let rosterRows = [];
  try {
    const { data, error } = await supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, vertical, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, event_date, seat_status, converted_user_id, triage_status, roster_quarantined_at, tool_config'
      )
      .eq('parent_table_code', cleanCode)
      .limit(150);
    if (!error && Array.isArray(data)) {
      rosterRows = data;
    }
  } catch {
    rosterRows = [];
  }

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const todayChicagoIso = getChicagoCalendarParts(nowDate).isoDate;
  const tomorrowChicagoIso = addCalendarDaysIso(todayChicagoIso, 1);
  const isWithin24hWindow = String(nextEventDate) <= tomorrowChicagoIso;
  let rollCallsQueued = 0;
  let emailsSent = 0;
  let smsSent = 0;

  for (const player of rosterRows) {
    if (
      !player?.id ||
      player.triage_status === 'suppressed' ||
      player.roster_quarantined_at ||
      player.tool_config?.isSyntheticProbe ||
      isSyntheticGrowthRecord(player)
    ) {
      continue;
    }
    const cleanEmail =
      typeof player.email === 'string' && player.email.trim().includes('@')
        ? player.email.trim().toLowerCase()
        : null;
    const cleanPhone = player.phone_e164 ? normalizePhoneE164(player.phone_e164) : null;
    if (!cleanEmail && !cleanPhone) continue;
    if (
      isSyntheticOrInternalLeadContact({
        email: cleanEmail,
        displayName: player.display_name,
        organizationName: player.organization_name,
        userId: player.converted_user_id,
        ownerUserId: OWNER_USER_ID,
      })
    ) {
      continue;
    }
    if (await isContactSuppressed(supabase, cleanEmail, cleanPhone)) continue;

    const nextSeatStatus = player.seat_status === 'declined' ? 'waitlist' : (player.seat_status || 'confirmed');
    const prevPlayerTc =
      player.tool_config && typeof player.tool_config === 'object' && !Array.isArray(player.tool_config)
        ? { ...player.tool_config }
        : {};
    delete prevPlayerTc.guestRecapSentAt;

    try {
      const upd = supabase
        .from('growth_captured_leads')
        .update({
          event_date: nextEventDate,
          seat_status: nextSeatStatus,
          rollcall_reminded_at: null,
          recap_sent_at: null,
          tool_config: prevPlayerTc,
          updated_at: nowIso,
        })
        .eq('id', player.id)
        .select('id');
      const op = upd && typeof upd.limit === 'function' ? upd.limit(1) : upd;
      await Promise.resolve(op).catch(() => null);
    } catch {
      /* non-fatal per-player rollover update */
    }

    rollCallsQueued += 1;

    if (effectiveSendMessages) {
      const sent = await sendRollCallMessage(
        supabase,
        {
          ...player,
          parent_table_code: cleanCode,
          organization_name: eventTitle || player.organization_name,
          event_date: nextEventDate,
        },
        { fetchImpl }
      );
      if (sent.emailSent) emailsSent += 1;
      if (sent.smsSent) smsSent += 1;

      if ((sent.emailSent || sent.smsSent) && isWithin24hWindow) {
        try {
          const stampUpd = supabase
            .from('growth_captured_leads')
            .update({
              rollcall_reminded_at: nowIso,
              updated_at: nowIso,
            })
            .eq('id', player.id)
            .select('id');
          const stampOp = stampUpd && typeof stampUpd.limit === 'function' ? stampUpd.limit(1) : stampUpd;
          await Promise.resolve(stampOp).catch(() => null);
        } catch {
          /* non-fatal rollcall_reminded_at stamp */
        }
      }
    }
  }

  return {
    rollCallsQueued,
    emailsSent,
    smsSent,
    ...(hostTableQuarantined ? { rosterQuarantined: true } : {}),
  };
}

async function isTableRosterQuarantined(supabase, tableCode) {
  const cleanCode = String(tableCode || '').trim().toUpperCase();
  if (!supabase || typeof supabase.from !== 'function' || !cleanCode) return false;
  try {
    const { data, error } = await supabase
      .from('growth_captured_leads')
      .select('id, roster_quarantined_at, bounce_count')
      .eq('table_code', cleanCode)
      .is('parent_table_code', null)
      .limit(1);
    const row = !error && Array.isArray(data) ? data[0] || null : null;
    if (!row) return false;
    return Boolean(row.roster_quarantined_at || Number(row.bounce_count || 0) >= 2);
  } catch {
    return false;
  }
}

export async function checkGrowthDeliverabilityCircuitBreaker(
  supabase,
  {
    referenceDate = new Date(),
    minSampleSends = 20,
    maxBounceRate = 0.05,
    hardBounceSpikeThreshold = 8,
  } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const since24hIso = new Date(refDate.getTime() - 24 * 60 * 60 * 1000).toISOString();
  if (!supabase || typeof supabase.from !== 'function') {
    return {
      ok: true,
      tripped: false,
      bounces24h: 0,
      quarantinedTables24h: 0,
      sampleSends24h: 0,
      bounceRate: 0,
    };
  }

  try {
    const [leadBouncesRes, outreachBouncesRes, quarantinedRes, receiptsRes, outreachTouch1Res, outreachTouch2Res] =
      await Promise.all([
        Promise.resolve()
          .then(() =>
            supabase
              .from('growth_captured_leads')
              .select('id, email')
              .gt('bounce_count', 0)
              .gte('updated_at', since24hIso)
              .limit(500)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            supabase
              .from('growth_auto_outreach_queue')
              .select('id, prospect_email')
              .eq('outreach_status', 'bounced')
              // The send, not updated_at: the rescue job touches a bounced row every
              // half hour, so by updated_at one bounce would never grow old.
              .gte('touch1_sent_at', since24hIso)
              .limit(500)
          )
          .catch(() => ({ data: [], error: null })),
        Promise.resolve()
          .then(() =>
            supabase
              .from('growth_captured_leads')
              .select('id', { count: 'exact', head: true })
              .gte('roster_quarantined_at', since24hIso)
          )
          .catch(() => ({ count: 0, error: null })),
        Promise.resolve()
          .then(() =>
            supabase
              .from('growth_captured_leads')
              .select('id', { count: 'exact', head: true })
              .gte('receipt_sent_at', since24hIso)
          )
          .catch(() => ({ count: 0, error: null })),
        Promise.resolve()
          .then(() =>
            supabase
              .from('growth_auto_outreach_queue')
              .select('id', { count: 'exact', head: true })
              .gte('touch1_sent_at', since24hIso)
          )
          .catch(() => ({ count: 0, error: null })),
        Promise.resolve()
          .then(() =>
            supabase
              .from('growth_auto_outreach_queue')
              .select('id', { count: 'exact', head: true })
              .gte('touch2_sent_at', since24hIso)
          )
          .catch(() => ({ count: 0, error: null })),
      ]);

    // A bounced organizer is a row in both tables. Counted twice, two bounces on
    // 2026-12-30 read as three and stopped every email.
    const bounces24h = new Set(
      [...(leadBouncesRes?.data || []), ...(outreachBouncesRes?.data || [])].map(
        (row) => String(row.email || row.prospect_email || row.id).trim().toLowerCase()
      )
    ).size;
    const quarantinedTables24h = Math.max(0, Number(quarantinedRes?.count || 0));
    const sampleSends24h =
      Math.max(0, Number(receiptsRes?.count || 0)) +
      Math.max(0, Number(outreachTouch1Res?.count || 0)) +
      Math.max(0, Number(outreachTouch2Res?.count || 0));
    const denominator = Math.max(sampleSends24h, bounces24h);
    const bounceRate = denominator > 0 ? Number((bounces24h / denominator).toFixed(4)) : 0;
    const tripped =
      bounces24h >= hardBounceSpikeThreshold ||
      quarantinedTables24h >= 3 ||
      (bounces24h >= 3 && sampleSends24h >= minSampleSends && bounceRate >= maxBounceRate);

    return {
      ok: true,
      tripped,
      bounces24h,
      quarantinedTables24h,
      sampleSends24h,
      bounceRate,
    };
  } catch {
    return {
      ok: true,
      tripped: false,
      bounces24h: 0,
      quarantinedTables24h: 0,
      sampleSends24h: 0,
      bounceRate: 0,
    };
  }
}

const SEEDED_CHARITY_BARE_PUBLISHER_NAMES = Object.freeze([
  'virginia mercury',
  'santa monica daily press',
  'furniture today',
  'the des moines register',
  'des moines register',
  'page six',
  'pokernews',
  'poker news',
  'card player',
  'cardplayer',
  'msn',
  'yahoo',
  'yahoo news',
  'yahoo sports',
  'yahoo finance',
  'google news',
  'bing news',
  'patch',
  'pr newswire',
  'business wire',
  'globenewswire',
  'associated press',
  'ap news',
  'reuters',
  'usa today',
  'new york post',
  'los angeles times',
  'chicago tribune',
]);

const SEEDED_CHARITY_PAST_RECAP_RE =
  /\b(raised\s+(?:over\s+|more\s+than\s+|nearly\s+)?\$|break(?:s|ing)?\s+.*record|broke\s+.*record|post-event\s+recap|winners?\s+crowned|wrapped\s+up|last\s+night'?s\s+gala)\b/i;

const SEEDED_CHARITY_GOSSIP_RE =
  /\b(no-show|arrested|indicted|pleads?\s+guilty|mugshot|paparazzi)\b/i;

function isBarePublisherOrNewsOutletLabel(rawLabel) {
  const clean = sanitizeDashes(String(rawLabel || ''))
    .toLowerCase()
    .replace(/^the\s+/i, '')
    .replace(/\.(?:com|org|net|io)$/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return false;
  return SEEDED_CHARITY_BARE_PUBLISHER_NAMES.some((pub) => {
    const normPub = pub.replace(/^the\s+/, '');
    return clean === normPub;
  });
}

function stripTrailingPublisherSuffix(rawText) {
  let text = sanitizeDashes(String(rawText || ''))
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  for (let pass = 0; pass < 2; pass += 1) {
    const splitMatch = /^(.{4,}?)\s+(?:-|\||:)\s+([A-Za-z0-9.'&\s]{2,48})$/.exec(text);
    if (!splitMatch) break;
    if (isBarePublisherOrNewsOutletLabel(splitMatch[2])) {
      text = splitMatch[1].trim();
    } else {
      break;
    }
  }
  return text;
}

function normalizeSeededCharityCity(rawCity) {
  const clean = sanitizeDashes(String(rawCity || ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!clean) return null;
  if (clean.length >= 2 && clean === clean.toUpperCase() && /[A-Z]/.test(clean)) {
    return clean.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return clean;
}

function extractBeneficiaryOrgFromCharityTitle(cleanTitle) {
  const t = String(cleanTitle || '').trim();
  if (!t) return null;

  const anteMatch = /^(Ante\s*4\s*Autism|Ante4Autism)\b/i.exec(t);
  if (anteMatch) {
    return anteMatch[1].replace(/\s+/g, '');
  }

  const supportsMatch =
    /(?:^|\b)(?:Supports?|Benefit(?:s|ing)?|Benefitting)\s+([A-Z0-9][A-Za-z0-9'&.\s-]{2,64}?)(?:\s+(?:Annual|Charity\s+Poker|Casino\s+Night|Poker\s+Night|Poker\s+Tournament|Poker\s+Gala|Hold'?em|Fundraiser|Gala|With|At|Through|In)\b|$)/i.exec(
      t
    );
  if (supportsMatch && !isBarePublisherOrNewsOutletLabel(supportsMatch[1])) {
    return supportsMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  const hostVerbMatch =
    /^([A-Z0-9][A-Za-z0-9'&.\s]{2,64}?)\s+(?:Hosts?|Presents?|Announces?|Holds?|Schedules?|Launches?)\s+/i.exec(
      t
    );
  if (hostVerbMatch && !isBarePublisherOrNewsOutletLabel(hostVerbMatch[1])) {
    return hostVerbMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  const leadingEventMatch =
    /^([A-Z0-9][A-Za-z0-9'&.\s]{2,64}?)\s+(?:\d+(?:st|nd|rd|th)\s+)?(?:Annual\s+)?(?:Charity\s+Poker|Casino\s+Night|Poker\s+Tournament|Poker\s+Night|Poker\s+Gala|Texas\s+Hold'?em)/i.exec(
      t
    );
  if (
    leadingEventMatch &&
    !/^(?:Supports?|Benefit(?:s|ing)?|Join|Play|Upcoming|Local)\b/i.test(leadingEventMatch[1]) &&
    !isBarePublisherOrNewsOutletLabel(leadingEventMatch[1])
  ) {
    return leadingEventMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  return null;
}

export function sanitizeSeededCharityListingCandidate({
  title = '',
  organizationName = '',
  city = null,
  state = null,
  sourceUrl = null,
} = {}) {
  const rawTitle = sanitizeDashes(String(title || '')).replace(/\s+/g, ' ').trim();
  const rawOrg = sanitizeDashes(String(organizationName || '')).replace(/\s+/g, ' ').trim();
  const normalizedCity = normalizeSeededCharityCity(city);
  const normalizedState =
    normalizeUsStateCode(state) ||
    (typeof state === 'string' && state.trim() ? state.trim().toUpperCase().slice(0, 16) : null);
  const cleanSourceUrl = sourceUrl ? sanitizeHttpUrl(sourceUrl, 500) : null;

  if (!rawTitle || isBarePublisherOrNewsOutletLabel(rawTitle)) {
    return {
      eligibleForPublicDirectory: false,
      isAnnualGalaRecapLead: false,
      rejectReason: 'bare_publisher_title',
      title: rawTitle,
      organizationName: isBarePublisherOrNewsOutletLabel(rawOrg) ? '' : rawOrg,
      city: normalizedCity,
      state: normalizedState,
      sourceUrl: cleanSourceUrl,
    };
  }

  const cleanTitle = stripTrailingPublisherSuffix(rawTitle).slice(0, 140);
  if (!cleanTitle || cleanTitle.length < 6 || isBarePublisherOrNewsOutletLabel(cleanTitle)) {
    return {
      eligibleForPublicDirectory: false,
      isAnnualGalaRecapLead: false,
      rejectReason: 'bare_publisher_title',
      title: cleanTitle,
      organizationName: '',
      city: normalizedCity,
      state: normalizedState,
      sourceUrl: cleanSourceUrl,
    };
  }

  let cleanedOrg = stripTrailingPublisherSuffix(rawOrg).slice(0, 120);
  if (!cleanedOrg || isBarePublisherOrNewsOutletLabel(cleanedOrg)) {
    cleanedOrg =
      extractBeneficiaryOrgFromCharityTitle(cleanTitle) ||
      (normalizedCity ? `${normalizedCity} Charity Poker Fundraiser` : cleanTitle.slice(0, 120));
  }

  const combinedText = `${rawTitle} ${rawOrg}`;
  if (SEEDED_CHARITY_GOSSIP_RE.test(combinedText)) {
    return {
      eligibleForPublicDirectory: false,
      isAnnualGalaRecapLead: false,
      rejectReason: 'non_event_gossip',
      title: cleanTitle,
      organizationName: cleanedOrg,
      city: normalizedCity,
      state: normalizedState,
      sourceUrl: cleanSourceUrl,
    };
  }

  if (SEEDED_CHARITY_PAST_RECAP_RE.test(combinedText)) {
    return {
      eligibleForPublicDirectory: false,
      isAnnualGalaRecapLead: true,
      rejectReason: 'past_event_recap',
      title: cleanTitle,
      organizationName: cleanedOrg,
      city: normalizedCity,
      state: normalizedState,
      sourceUrl: cleanSourceUrl,
    };
  }

  return {
    eligibleForPublicDirectory: true,
    isAnnualGalaRecapLead: false,
    rejectReason: null,
    title: cleanTitle,
    organizationName: cleanedOrg,
    city: normalizedCity,
    state: normalizedState,
    sourceUrl: cleanSourceUrl,
  };
}

export async function promoteVerifiedPublicEventsFromSocialLeads(
  supabase,
  {
    socialLeadId = null,
    socialLeadIds = null,
    limit = 6,
    referenceDate = new Date(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return {
      ok: false,
      promotedCount: 0,
      charityListings: [],
      leagueListings: [],
      skipped: [],
      error: 'Database Service Unavailable',
    };
  }

  const safeLimit = Math.max(1, Math.min(30, Math.round(Number(limit) || 6)));
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();

  const explicitIds = [
    ...(socialLeadId ? [String(socialLeadId).trim()] : []),
    ...(Array.isArray(socialLeadIds)
      ? socialLeadIds.map((id) => String(id || '').trim())
      : []),
  ]
    .filter(Boolean)
    .slice(0, 50);

  let leadRows = [];
  try {
    let q = supabase
      .from('growth_social_leads')
      .select(
        'id, ref_code, vertical, platform, source_kind, author_handle, post_url, extracted_website, raw_text, whale_score, city, state, event_month, nonprofit_ein, nonprofit_revenue_dollars, status, admin_notes'
      );
    if (explicitIds.length > 0) {
      // in-list: bounded max 50 socialLeadIds requested for unclaimed directory promotion
      q = q.in('id', explicitIds.slice(0, 50));
    } else {
      if (typeof q.neq === 'function') q = q.neq('status', 'suppressed');
      // in-list: bounded 2 public directory verticals (charities + bar_leagues)
      q = q.in('vertical', ['charities', 'bar_leagues']);
      if (typeof q.not === 'function') {
        q = q.not('city', 'is', null).not('state', 'is', null);
      }
      if (typeof q.order === 'function') {
        q = q.order('whale_score', { ascending: false });
      }
      if (typeof q.limit === 'function') {
        q = q.limit(safeLimit * 3);
      }
    }
    const { data, error } = await q;
    if (!error && Array.isArray(data)) {
      leadRows = data;
    }
  } catch {
    leadRows = [];
  }

  const charityListings = [];
  const leagueListings = [];
  const skipped = [];

  for (const lead of leadRows) {
    if (charityListings.length + leagueListings.length >= safeLimit) break;
    if (!lead || typeof lead !== 'object') continue;
    if (String(lead.status || '').toLowerCase() === 'suppressed') {
      skipped.push({ id: lead.id, reason: 'suppressed' });
      continue;
    }
    if (isSyntheticGrowthRecord(lead) || isNonPokerHarvestNoise(lead.raw_text || '')) {
      skipped.push({ id: lead.id, reason: 'synthetic_or_noise' });
      continue;
    }
    const cleanCity = typeof lead.city === 'string' && lead.city.trim() ? lead.city.trim().slice(0, 80) : null;
    const cleanState = normalizeUsStateCode(lead.state);
    const sourceUrl = sanitizeHttpUrl(lead.post_url, 500);
    if (!cleanCity || !cleanState || !sourceUrl) {
      skipped.push({ id: lead.id, reason: 'missing_geo_or_source_url' });
      continue;
    }

    const meta = parseSocialLeadMeta(lead.admin_notes || '');
    const extractedOrg = extractOrganizationTitleFromLead({
      organizationName: meta.nonprofitName || null,
      authorHandle: lead.author_handle,
      rawText: lead.raw_text,
    });
    const cleanHeadline = sanitizeDashes(
      String(lead.raw_text || '')
        .split(/(?<=[.!?])\s+|\r?\n+/)[0] || ''
    )
      .trim()
      .slice(0, 120);
    const orgTitle = sanitizeDashes(extractedOrg || '').trim().slice(0, 120);
    const rawEventTitle = (cleanHeadline.length >= 8 ? cleanHeadline : orgTitle).slice(0, 140);

    const sanitizedListing = sanitizeSeededCharityListingCandidate({
      title: rawEventTitle,
      organizationName: orgTitle,
      city: cleanCity,
      state: cleanState,
      sourceUrl,
    });

    if (!sanitizedListing.eligibleForPublicDirectory) {
      if (sanitizedListing.isAnnualGalaRecapLead && lead.id) {
        const recapNotes = serializeSocialLeadMeta(lead.admin_notes, {
          annualGalaRecap: true,
          annualGalaRecapDetectedAt: nowIso,
          ...(sanitizedListing.organizationName
            ? { nonprofitName: sanitizedListing.organizationName }
            : {}),
        });
        const recapPatch = {
          admin_notes: recapNotes,
          ...(!lead.extracted_website && sourceUrl && !isNewsOrAggregatorUrl(sourceUrl)
            ? { extracted_website: sourceUrl }
            : {}),
          updated_at: nowIso,
        };
        await Promise.resolve(
          supabase
            .from('growth_social_leads')
            .update(recapPatch)
            .eq('id', lead.id)
            .select('id')
        ).catch(() => null);
        skipped.push({
          id: lead.id,
          reason: 'annual_gala_recap_routed',
          isAnnualGalaRecapLead: true,
          organizationName: sanitizedListing.organizationName,
        });
        continue;
      }
      skipped.push({
        id: lead.id,
        reason: sanitizedListing.rejectReason || 'ineligible_listing_candidate',
      });
      continue;
    }

    const eventTitle = sanitizedListing.title;
    const sanitizedOrgTitle = sanitizedListing.organizationName;
    const normalizedListingCity = sanitizedListing.city || cleanCity;
    const normalizedListingState = sanitizedListing.state || cleanState;

    if (
      !eventTitle ||
      eventTitle.length < 6 ||
      isSyntheticGrowthRecord({ organization_name: sanitizedOrgTitle, event_title: eventTitle })
    ) {
      skipped.push({ id: lead.id, reason: 'missing_or_synthetic_title' });
      continue;
    }

    if (lead.vertical === 'bar_leagues') {
      const existingClockRes = await Promise.resolve()
        .then(() =>
          supabase
            .from('growth_live_clocks')
            .select('table_code, listing_origin, is_public_league')
            .eq('source_url', sourceUrl)
            .limit(1)
        )
        .catch(() => ({ data: [], error: null }));
      const existingClock =
        !existingClockRes?.error && Array.isArray(existingClockRes?.data)
          ? existingClockRes.data[0] || null
          : null;

      if (existingClock?.listing_origin === 'organizer_verified') {
        skipped.push({ id: lead.id, reason: 'already_organizer_verified', tableCode: existingClock.table_code });
        continue;
      }

      const tableCode = existingClock?.table_code || generateTableCode('bar_leagues');
      const clockPayload = {
        table_code: tableCode,
        vertical: 'bar_leagues',
        event_title: eventTitle,
        is_public_league: true,
        listing_origin: 'public_unclaimed',
        source_url: sourceUrl,
        league_city: normalizedListingCity,
        league_state: normalizedListingState,
        updated_at: nowIso,
      };

      const { data: savedClocks, error: clockErr } = await supabase
        .from('growth_live_clocks')
        .upsert(clockPayload, { onConflict: 'table_code' })
        .select('table_code, event_title, league_city, league_state, listing_origin, source_url')
        .limit(1);
      const savedClock = !clockErr && Array.isArray(savedClocks) ? savedClocks[0] || null : null;
      if (savedClock) {
        leagueListings.push(savedClock);
      } else {
        skipped.push({ id: lead.id, reason: clockErr?.message || 'clock_upsert_failed' });
      }
      continue;
    }

    const existingCharityRes = await Promise.resolve()
      .then(() =>
        supabase
          .from('growth_charity_events')
          .select('id, slug, table_code, listing_origin')
          .eq('source_url', sourceUrl)
          .limit(1)
      )
      .catch(() => ({ data: [], error: null }));
    const existingCharity =
      !existingCharityRes?.error && Array.isArray(existingCharityRes?.data)
        ? existingCharityRes.data[0] || null
        : null;

    if (existingCharity?.listing_origin === 'organizer_verified') {
      skipped.push({ id: lead.id, reason: 'already_organizer_verified', slug: existingCharity.slug });
      continue;
    }

    const plan = calculateCharityPlan({
      expectedPlayers: 60,
      buyIn: 100,
      durationHours: 3.5,
      tableSponsorPrice: 250,
      prizeMode: 'cash_split',
    });
    const resolvedOrgName =
      sanitizedOrgTitle || `${normalizedListingCity} Charity Poker Fundraiser`;
    const nonprofitEin = lead.nonprofit_ein || meta.nonprofitEin || null;

    if (existingCharity?.id) {
      const { data: updRows, error: updErr } = await supabase
        .from('growth_charity_events')
        .update({
          organization_name: resolvedOrgName,
          event_title: eventTitle,
          city: normalizedListingCity,
          state: normalizedListingState,
          event_month: lead.event_month || null,
          nonprofit_ein: nonprofitEin,
          is_public: true,
          listing_origin: 'public_unclaimed',
          source_url: sourceUrl,
          updated_at: nowIso,
        })
        .eq('id', existingCharity.id)
        .select('slug, table_code, organization_name, event_title, city, state, listing_origin, source_url, nonprofit_ein')
        .limit(1);
      const updRow = !updErr && Array.isArray(updRows) ? updRows[0] || null : null;
      if (updRow) {
        charityListings.push(updRow);
      } else {
        skipped.push({ id: lead.id, reason: updErr?.message || 'charity_update_failed' });
      }
    } else {
      const slug = slugifyCharityEvent(resolvedOrgName || eventTitle, normalizedListingCity);
      const tableCode = generateTableCode('charities');
      const { data: insRows, error: insErr } = await supabase
        .from('growth_charity_events')
        .insert({
          slug,
          table_code: tableCode,
          organizer_lead_id: null,
          organization_name: resolvedOrgName,
          event_title: eventTitle,
          city: normalizedListingCity,
          state: normalizedListingState,
          event_month: lead.event_month || null,
          target_raise_dollars: plan.netCharityRaise,
          suggested_buyin_dollars: 100,
          table_sponsor_dollars: 250,
          expected_players: 60,
          duration_hours: 3.5,
          prize_mode: plan.prizeMode,
          blind_structure: plan.blindLevels,
          is_public: true,
          listing_origin: 'public_unclaimed',
          source_url: sourceUrl,
          nonprofit_ein: nonprofitEin,
        })
        .select('slug, table_code, organization_name, event_title, city, state, listing_origin, source_url, nonprofit_ein')
        .limit(1);
      const insRow = !insErr && Array.isArray(insRows) ? insRows[0] || null : null;
      if (insRow) {
        charityListings.push(insRow);
      } else {
        skipped.push({ id: lead.id, reason: insErr?.message || 'charity_insert_failed' });
      }
    }
  }

  return {
    ok: true,
    promotedCount: charityListings.length + leagueListings.length,
    charityListings,
    leagueListings,
    skipped,
  };
}

export const seedUnclaimedPublicCharityListingsFromHarvest =
  promoteVerifiedPublicEventsFromSocialLeads;

export async function emitGrowthQualifiedLeadCapiOnce(
  supabase,
  leadRow,
  {
    trigger = 'step2_completed',
    qrScansCount = 0,
    fetchImpl = globalThis.fetch,
  } = {}
) {
  try {
    if (!supabase || typeof supabase.from !== 'function' || !leadRow?.id) {
      return { ok: false, sent: false, reason: 'missing_lead' };
    }
    if (leadRow.meta_capi_qualified_sent_at) {
      return { ok: true, sent: false, reason: 'already_sent' };
    }
    let hydratedLead = leadRow;
    if (!hydratedLead.email && !hydratedLead.phone_e164) {
      const fullRes = await Promise.resolve()
        .then(() =>
          supabase
            .from('growth_captured_leads')
            .select(
              'id, vertical, display_name, email, phone_e164, city, state, meta_capi_qualified_sent_at, tool_config'
            )
            .eq('id', leadRow.id)
            .limit(1)
        )
        .catch(() => ({ data: [], error: null }));
      const fullRow =
        !fullRes?.error && Array.isArray(fullRes?.data) ? fullRes.data[0] || null : null;
      if (fullRow) {
        if (fullRow.meta_capi_qualified_sent_at) {
          return { ok: true, sent: false, reason: 'already_sent' };
        }
        hydratedLead = { ...leadRow, ...fullRow };
      }
    }

    if (
      hydratedLead.tool_config?.isSyntheticProbe === true ||
      isSyntheticGrowthRecord(hydratedLead)
    ) {
      return { ok: true, sent: false, reason: 'synthetic_probe' };
    }

    const tc =
      hydratedLead.tool_config &&
      typeof hydratedLead.tool_config === 'object' &&
      !Array.isArray(hydratedLead.tool_config)
        ? hydratedLead.tool_config
        : {};
    let resolvedLeadgenId = String(tc.metaLeadgenId || tc.leadgenId || '').trim();

    if (!/^[0-9]{6,32}$/.test(resolvedLeadgenId)) {
      resolvedLeadgenId = '';
      const emailHash = hydratedLead.email ? hashEmailForCrm(hydratedLead.email) : '';
      const phoneHash = hydratedLead.phone_e164 ? hashPhoneForLeadMatch(hydratedLead.phone_e164) : '';
      if (emailHash) {
        const intakeByEmail = await Promise.resolve()
          .then(() =>
            supabase
              .from('meta_lead_ads_intake')
              .select('leadgen_id')
              .eq('email_sha256', emailHash)
              .order('created_at', { ascending: false })
              .limit(1)
          )
          .catch(() => ({ data: [], error: null }));
        const hit =
          !intakeByEmail?.error && Array.isArray(intakeByEmail?.data)
            ? intakeByEmail.data[0] || null
            : null;
        if (hit?.leadgen_id && /^[0-9]{6,32}$/.test(String(hit.leadgen_id))) {
          resolvedLeadgenId = String(hit.leadgen_id);
        }
      }
      if (!resolvedLeadgenId && phoneHash) {
        const intakeByPhone = await Promise.resolve()
          .then(() =>
            supabase
              .from('meta_lead_ads_intake')
              .select('leadgen_id')
              .eq('phone_sha256', phoneHash)
              .order('created_at', { ascending: false })
              .limit(1)
          )
          .catch(() => ({ data: [], error: null }));
        const hit =
          !intakeByPhone?.error && Array.isArray(intakeByPhone?.data)
            ? intakeByPhone.data[0] || null
            : null;
        if (hit?.leadgen_id && /^[0-9]{6,32}$/.test(String(hit.leadgen_id))) {
          resolvedLeadgenId = String(hit.leadgen_id);
        }
      }
    }

    const nowIso = new Date().toISOString();
    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({
        meta_capi_qualified_sent_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', leadRow.id)
      .is('meta_capi_qualified_sent_at', null)
      .select('id')
      .limit(1);

    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) {
      return { ok: true, sent: false, reason: 'already_claimed' };
    }

    const fallbackSynthesizedLeadId =
      resolvedLeadgenId ||
      String(
        BigInt(
          `0x${createHash('sha256').update(String(leadRow.id)).digest('hex').slice(0, 12)}`
        )
      ).slice(0, 15);

    const { firstName, lastName } = splitFullName(hydratedLead.display_name || '');
    const eventId = `growth_qual_${String(hydratedLead.id).replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 60)}`;

    const capiRes = await sendMetaCrmConversion(
      {
        stage: 'QualifiedLead',
        leadId: fallbackSynthesizedLeadId,
        eventId,
        email: hydratedLead.email || '',
        phone: hydratedLead.phone_e164 || '',
        firstName,
        lastName,
        city: hydratedLead.city || '',
        state: hydratedLead.state || '',
        userId: String(hydratedLead.id),
        customData: {
          vertical: String(hydratedLead.vertical || 'home_games'),
          trigger: String(trigger || 'step2_completed'),
          qr_scans_count: Number(qrScansCount || 0),
          has_meta_leadgen: Boolean(resolvedLeadgenId),
        },
      },
      fetchImpl
    ).catch(() => ({ sent: false, reason: 'capi_exception' }));

    return {
      ok: true,
      stampedAt: nowIso,
      sent: Boolean(capiRes?.sent),
      leadId: fallbackSynthesizedLeadId,
      reason: capiRes?.reason || null,
    };
  } catch {
    return { ok: false, sent: false, reason: 'unexpected_error' };
  }
}

export async function notifyOwnerOnInboundGrowthReply(
  supabase,
  leadRow,
  replyEntry,
  {
    fetchImpl = globalThis.fetch,
    notifyFn = null,
    queueRows = null,
    nowIso = null,
    skipReferralEnqueue = false,
  } = {}
) {
  try {
    if (!supabase || typeof supabase.from !== 'function') {
      return { ok: false, alerted: false, reason: 'missing_client' };
    }
    const effectiveNowIso =
      nowIso ||
      (typeof replyEntry?.receivedAt === 'string' && replyEntry.receivedAt.trim()
        ? replyEntry.receivedAt.trim()
        : new Date().toISOString());
    const senderEmail = String(replyEntry?.from || leadRow?.email || '')
      .trim()
      .toLowerCase();
    const rawReplyBody = String(
      replyEntry?.text || replyEntry?.body || replyEntry?.snippet || ''
    ).trim();
    const subjectLine = sanitizeDashes(String(replyEntry?.subject || 'Inbound Reply')).slice(0, 140);
    const snippet = sanitizeDashes(
      String(replyEntry?.snippet || rawReplyBody || '')
        .replace(/\s+/g, ' ')
        .trim()
    ).slice(0, 240);

    const resolvedOrgLabel = sanitizeDashes(
      leadRow?.organization_name ||
        leadRow?.display_name ||
        leadRow?.table_code ||
        replyEntry?.organizationName ||
        'Organizer'
    ).slice(0, 100);

    const explicitIntent =
      typeof replyEntry?.intent === 'string' &&
      replyEntry.intent &&
      replyEntry.intent !== 'interested_or_question'
        ? replyEntry.intent
        : null;
    const replyIntent =
      explicitIntent ||
      classifyInboundGrowthReplyIntent(rawReplyBody || snippet, subjectLine, {
        senderEmail,
      });
    const referredEmail =
      (typeof replyEntry?.referredEmail === 'string' && replyEntry.referredEmail.trim()
        ? replyEntry.referredEmail.trim().toLowerCase()
        : null) ||
      extractReferredDecisionMakerEmail(`${rawReplyBody}\n${subjectLine}`, {
        senderEmail,
      }) ||
      null;
    const smartReplyDraft =
      (typeof replyEntry?.smartReplyDraft === 'string' && replyEntry.smartReplyDraft.trim()
        ? replyEntry.smartReplyDraft.trim()
        : null) ||
      buildSmartReplyDraftForIntent({
        intent: replyIntent,
        organizationName: resolvedOrgLabel,
        senderName: replyEntry?.senderName || leadRow?.display_name || null,
        referredEmail,
      });

    // Resolve matched growth_auto_outreach_queue rows and persist reply_intent, smart_reply_draft & referred_email (#12, #17a)
    let matchedQueueRows = Array.isArray(queueRows)
      ? queueRows.filter((q) => q?.id)
      : [];
    if (matchedQueueRows.length === 0 && (leadRow?.id || senderEmail)) {
      try {
        if (leadRow?.id) {
          const { data: byLeadQ } = await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .select('id, captured_lead_id, venue_id, website_url, vertical, city, state, organization_name')
              .eq('captured_lead_id', leadRow.id)
              .limit(5)
          ).catch(() => ({ data: [] }));
          if (Array.isArray(byLeadQ) && byLeadQ.length > 0) {
            matchedQueueRows = byLeadQ.filter((q) => q?.id);
          }
        }
        if (matchedQueueRows.length === 0 && senderEmail) {
          const { data: byEmailQ } = await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .select('id, captured_lead_id, venue_id, website_url, vertical, city, state, organization_name')
              .eq('prospect_email', senderEmail)
              .limit(5)
          ).catch(() => ({ data: [] }));
          if (Array.isArray(byEmailQ) && byEmailQ.length > 0) {
            matchedQueueRows = byEmailQ.filter((q) => q?.id);
          }
        }
      } catch {
        /* fail-soft outreach queue lookup */
      }
    }

    if (matchedQueueRows.length > 0 && replyIntent !== 'unsubscribe' && replyIntent !== 'auto_reply') {
      const persistedIntent =
        typeof replyEntry?.canonicalIntent === 'string' && replyEntry.canonicalIntent.trim()
          ? replyEntry.canonicalIntent.trim()
          : replyIntent;
      const fullQueuePatch = {
        outreach_status: 'replied',
        replied_at: effectiveNowIso,
        next_touch_after: null,
        reply_intent: persistedIntent,
        smart_reply_draft: smartReplyDraft || null,
        ...(referredEmail ? { referred_email: referredEmail } : {}),
        updated_at: effectiveNowIso,
      };
      for (const qRow of matchedQueueRows) {
        const { error: qUpdErr } = await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update(fullQueuePatch)
            .eq('id', qRow.id)
            .select('id')
        ).catch((e) => ({ error: e }));
        if (qUpdErr) {
          await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update({
                outreach_status: 'replied',
                replied_at: effectiveNowIso,
                next_touch_after: null,
                updated_at: effectiveNowIso,
              })
              .eq('id', qRow.id)
              .select('id')
          ).catch(() => null);
        }
      }
    }

    if (leadRow?.id && replyIntent !== 'unsubscribe') {
      const existingTc =
        leadRow.tool_config &&
        typeof leadRow.tool_config === 'object' &&
        !Array.isArray(leadRow.tool_config)
          ? leadRow.tool_config
          : {};
      const nextTc = {
        ...existingTc,
        lastReplyIntent: replyIntent,
        ...(smartReplyDraft ? { smartReplyDraft } : {}),
        ...(referredEmail ? { referredManagerEmail: referredEmail } : {}),
      };
      leadRow = { ...leadRow, tool_config: nextTc };
      await Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .update({
            tool_config: nextTc,
            updated_at: effectiveNowIso,
          })
          .eq('id', leadRow.id)
          .select('id')
      ).catch(() => null);
    }

    // Automatically enqueue referred decision-maker when attributable & valid (#12)
    let referralQueued = false;
    if (
      !skipReferralEnqueue &&
      replyIntent === 'referral' &&
      referredEmail &&
      !isSyntheticDeliverabilityProbeEmail(referredEmail) &&
      typeof upsertScrapedLeadAndEnqueueOutreach === 'function'
    ) {
      const qRef = matchedQueueRows[0] || null;
      const refDomain = referredEmail.split('@')[1] || '';
      const fallbackWebsite =
        qRef?.website_url ||
        (refDomain && !PERSONAL_FREEMAIL_DOMAINS.has(refDomain) ? `https://${refDomain}` : null);
      if (fallbackWebsite) {
        const enqRes = await upsertScrapedLeadAndEnqueueOutreach(supabase, {
          email: referredEmail,
          prospectName: resolvedOrgLabel,
          organizationName: qRef?.organization_name || leadRow?.organization_name || resolvedOrgLabel,
          vertical: qRef?.vertical || leadRow?.vertical || 'poker_clubs',
          sourceType: 'inbound_referral',
          websiteUrl: fallbackWebsite,
          venueId: qRef?.venue_id || null,
          city: qRef?.city || leadRow?.city || null,
          state: qRef?.state || leadRow?.state || null,
          whaleScore: Math.max(85, Number(leadRow?.whale_score || 85)),
          extraMetadata: {
            extractionMethod: 'mailto',
            referredByEmail: senderEmail || null,
          },
          nowIso: effectiveNowIso,
        }).catch(() => null);
        referralQueued = Boolean(enqRes?.queued);
      }
    }

    // A business that answered an email we sent always reaches the owner, with or
    // without a lead record.
    if (!leadRow?.id && matchedQueueRows[0]) {
      const [row] = matchedQueueRows;
      leadRow = { id: row.id, organization_name: row.organization_name, vertical: row.vertical, city: row.city, state: row.state, email: senderEmail };
    }
    if (!leadRow?.id) {
      return {
        ok: false,
        alerted: false,
        reason: 'missing_lead',
        replyIntent,
        referredEmail,
        smartReplyDraft,
        referralQueued,
      };
    }

    const ownerContact = await resolveOwnerAlertContact(supabase);
    if (isCapturedLeadFilteredFromOwnerAlert(leadRow, ownerContact)) {
      return {
        ok: true,
        alerted: false,
        reason: 'synthetic_or_owner',
        replyIntent,
        referredEmail,
        smartReplyDraft,
        referralQueued,
      };
    }
    const projected = projectCapturedLeadRow(leadRow);
    const whaleScore = Number(projected.whale_score ?? leadRow.whale_score ?? 0);
    if (whaleScore < 70 && matchedQueueRows.length === 0) {
      return {
        ok: true,
        alerted: false,
        reason: 'below_whale_threshold',
        whaleScore,
        replyIntent,
        referredEmail,
        smartReplyDraft,
        referralQueued,
      };
    }

    const orgOrName = sanitizeDashes(
      projected.organization_name || projected.display_name || projected.table_code || 'Organizer'
    ).slice(0, 100);
    const intentBadge = sanitizeDashes(replyIntent.replace(/_/g, ' ').toUpperCase());
    const referralNote = referredEmail ? ` | Referred: ${referredEmail}` : '';
    const leadDeepPath = `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(leadRow.id))}`;
    const crmUrl = buildPublicUrl(leadDeepPath);

    const bellRes = await deliverOwnerNotification(
      supabase,
      {
        userId: OWNER_USER_ID,
        type: 'system',
        title: `Whale Email Reply [${intentBadge}]: ${orgOrName} (Score ${whaleScore})`.slice(0, 120),
        body: `${subjectLine}${referralNote}${snippet ? ` - ${snippet}` : ''}`.slice(0, 460),
        url: leadDeepPath,
        tag: `growth-inbound-reply-${leadRow.id}-${Date.now()}`,
        data: {
          kind: 'growth_inbound_email_reply',
          leadId: String(leadRow.id),
          tableCode: projected.table_code || null,
          whaleScore,
          replyIntent,
          referredEmail: referredEmail || null,
          referralQueued,
        },
      },
      notifyFn
    );

    let emailSent = false;
    if (ownerContact.email && !(await isContactSuppressed(supabase, ownerContact.email, null))) {
      const mailRes = await sendTransactionalEmail({
        to: ownerContact.email,
        replyTo: replyEntry?.from || null,
        subject: `[Inbound Whale Reply - ${intentBadge}] ${orgOrName} (Score ${whaleScore}) - Smarter.Poker`,
        html: [
          '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
          `<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">INBOUND WHALE EMAIL REPLY (${escapeHtml(intentBadge)})</div>`,
          `<h1 style="font-size:20px;margin:10px 0 8px;color:#f8fafc;">${escapeHtml(orgOrName)} (${escapeHtml(projected.table_code || 'Lead')})</h1>`,
          `<p style="font-size:13px;color:#94a3b8;margin:0 0 12px;">From: ${escapeHtml(String(replyEntry?.from || projected.email || ''))} | Intent: <strong>${escapeHtml(intentBadge)}</strong>${referredEmail ? ` | Referred Contact: <strong>${escapeHtml(referredEmail)}</strong>` : ''} | Subject: ${escapeHtml(subjectLine)}</p>`,
          `<div style="background:#081121;border:1px solid #1e3a5f;padding:14px;font-size:14px;line-height:1.6;color:#e2e8f0;margin-bottom:14px;">${escapeHtml(snippet || '(No snippet)')}</div>`,
          smartReplyDraft
            ? `<div style="background:#081121;border:1px solid #38bdf8;padding:12px 14px;font-size:13px;line-height:1.55;color:#cbd5e1;margin-bottom:16px;"><div style="font-size:11px;font-weight:800;color:#5cc8fb;text-transform:uppercase;margin-bottom:6px;">Suggested 1-Click Smart Reply Draft</div><div style="white-space:pre-line;">${escapeHtml(smartReplyDraft)}</div></div>`
            : '',
          `<a href="${escapeHtml(crmUrl)}" style="display:inline-block;padding:10px 18px;background:#38bdf8;color:#04131d;font-weight:800;font-size:13px;text-decoration:none;">Open Conversation In Growth CRM</a>`,
          `<p style="font-size:12px;color:#94a3b8;border-top:1px solid #1e293b;padding-top:12px;margin:18px 0 0;">${escapeHtml(FOOTER_POSTAL_LINE)}</p>`,
          '</div>',
        ].join(''),
        text: [
          `SMARTER.POKER INBOUND WHALE EMAIL REPLY (${intentBadge})`,
          `${orgOrName} (Score ${whaleScore})`,
          `From: ${replyEntry?.from || projected.email || ''}`,
          `Intent: ${replyIntent}`,
          referredEmail ? `Referred Decision-Maker: ${referredEmail}` : '',
          `Subject: ${subjectLine}`,
          '',
          snippet || '(No snippet)',
          '',
          smartReplyDraft ? `Suggested Smart Reply:\n${smartReplyDraft}\n` : '',
          `Open Growth CRM: ${crmUrl}`,
          FOOTER_POSTAL_LINE,
        ]
          .filter(Boolean)
          .join('\n'),
        idempotencyKey: `growth-inbound-reply-${leadRow.id}-${String(replyEntry?.receivedAt || nowIsoSnapshot())}`,
        fetchImpl,
      });
      emailSent = Boolean(mailRes?.ok);
    }

    return {
      ok: true,
      alerted: Boolean(bellRes?.ok || emailSent),
      bellOk: Boolean(bellRes?.ok),
      emailSent,
      replyIntent,
      referredEmail,
      smartReplyDraft,
      referralQueued,
    };
  } catch {
    return { ok: false, alerted: false, reason: 'unexpected_error' };
  }
}

function nowIsoSnapshot() {
  return new Date().toISOString().slice(0, 19);
}

async function sendPreAnniversaryCloneDripMessage(
  supabase,
  host,
  { annivYear, fetchImpl = globalThis.fetch } = {}
) {
  // A business the scraper found never asked for this.
  if (isScrapedColdLead(host)) return { emailSent: false, smsSent: false, suppressed: true };
  const cleanEmail =
    typeof host.email === 'string' && host.email.trim().includes('@')
      ? host.email.trim().toLowerCase()
      : null;
  if (!cleanEmail) return { emailSent: false };
  if (await isContactSuppressed(supabase, cleanEmail, host.phone_e164)) {
    return { emailSent: false, suppressed: true };
  }
  const code = String(host.table_code || '').trim().toUpperCase();
  if (!code) return { emailSent: false };

  const projected = projectCapturedLeadRow(host);
  const cfg = VERTICAL_CONFIG[projected.vertical] || VERTICAL_CONFIG.charities;
  const cloneToken = issueEventCloneToken(code);
  if (!cloneToken) return { emailSent: false };

  const cloneUrl = buildPublicUrl(
    `${cfg.startPath}?clone=${encodeURIComponent(code)}&ct=${encodeURIComponent(cloneToken)}`
  );
  const resolvedKey =
    (typeof host.contact_key === 'string' && host.contact_key.trim()) || `email:${cleanEmail}`;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, `email:${cleanEmail}`);
  const orgTitle = sanitizeDashes(
    String(host.organization_name || host.tool_config?.eventTitle || cfg.label).trim()
  ).slice(0, 110);
  const hostName =
    host.display_name && String(host.display_name).trim()
      ? sanitizeDashes(String(host.display_name).trim().slice(0, 80))
      : 'Organizer';

  const subject = sanitizeDashes(
    `Clone Your ${annivYear} ${orgTitle} Setup In 1 Click (45-Day Pre-Event Kickoff) - Smarter.Poker`
  );
  const html = [
    '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
    '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">45-DAY ANNUAL EVENT CLONE KICKOFF</div>',
    `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">Ready For Your ${escapeHtml(annivYear)} ${escapeHtml(orgTitle)}?</h1>`,
    `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(hostName)}, your annual event anniversary is 45 days away. Clone last year&#39;s table settings, blind structure, sponsor tiers, and QR check-in kit into a fresh ${escapeHtml(annivYear)} event in one click.</p>`,
    `<div style="margin:0 0 20px;"><a href="${escapeHtml(cloneUrl)}" style="display:inline-block;padding:12px 18px;background:#38bdf8;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">1-Click Clone Last Year&#39;s Event</a></div>`,
    '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
    `Sent because you hosted table ${escapeHtml(code)} on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
    '</p>',
    '</div>',
  ].join('');
  const text = [
    'SMARTER.POKER 45-DAY ANNUAL EVENT CLONE KICKOFF',
    `${annivYear} ${orgTitle}`,
    '',
    `Hi ${hostName}, clone last year's event settings (${code}) in one click:`,
    cloneUrl,
    '',
    `One-Click Unsubscribe: ${unsubscribeUrl}`,
    FOOTER_POSTAL_LINE,
  ].join('\n');

  const mailRes = await sendTransactionalEmail({
    to: cleanEmail,
    subject,
    html,
    text,
    idempotencyKey: `growth-preanniv-45d-${host.id}-${annivYear}`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    fetchImpl,
  });

  return { emailSent: Boolean(mailRes?.ok), cloneUrl };
}

async function sendDormantHostReactivationMessage(
  supabase,
  host,
  { fetchImpl = globalThis.fetch } = {}
) {
  if (!host || isScrapedColdLead(host)) return { emailSent: false };
  const cleanEmail =
    typeof host.email === 'string' && host.email.trim().includes('@')
      ? host.email.trim().toLowerCase()
      : null;
  if (!cleanEmail) return { emailSent: false };
  if (await isContactSuppressed(supabase, cleanEmail, host.phone_e164)) {
    return { emailSent: false, suppressed: true };
  }
  const code = String(host.table_code || '').trim().toUpperCase();
  if (!code) return { emailSent: false };

  const projected = projectCapturedLeadRow(host);
  const cfg = VERTICAL_CONFIG[projected.vertical] || VERTICAL_CONFIG.home_games;
  const rolloverToken = issueHostRolloverToken({ leadId: host.id, tableCode: code });
  const startPath = projected.vertical === 'bar_leagues' ? '/start/bar-league' : '/start/home-game';
  const rolloverUrl = rolloverToken
    ? buildPublicUrl(
        `${startPath}?rollover=${encodeURIComponent(rolloverToken)}&code=${encodeURIComponent(code)}`
      )
    : buildPublicUrl(`${startPath}?rebook=${encodeURIComponent(code)}`);
  const tvClockUrl = buildPublicUrl(`/tv/${encodeURIComponent(code)}`);
  const resolvedKey =
    (typeof host.contact_key === 'string' && host.contact_key.trim()) || `email:${cleanEmail}`;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, `email:${cleanEmail}`);
  const hostName =
    host.display_name && String(host.display_name).trim()
      ? sanitizeDashes(String(host.display_name).trim().slice(0, 80))
      : 'Host';
  const eventLabel = sanitizeDashes(
    String(host.organization_name || host.tool_config?.eventTitle || cfg.label).trim()
  ).slice(0, 100);

  const subject = sanitizeDashes(
    `Ready For Your Next ${eventLabel} Night? 1-Tap Roster & TV Clock (${code}) - Smarter.Poker`
  );
  const html = [
    '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
    '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">1-TAP HOST TABLE ROLLOVER</div>',
    `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">Spin Up Your Next ${escapeHtml(eventLabel)} (${escapeHtml(code)})</h1>`,
    `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(hostName)}, your saved blind structure, player roster, and Smart TV clock for table ${escapeHtml(code)} are ready whenever your next game runs. Tap below to roll over your next game date in one click or open your live TV blind timer.</p>`,
    '<div style="margin:0 0 20px;">',
    `<a href="${escapeHtml(rolloverUrl)}" style="display:inline-block;padding:12px 18px;margin:0 10px 10px 0;background:#38bdf8;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">1-Tap Schedule Next Game</a>`,
    `<a href="${escapeHtml(tvClockUrl)}" style="display:inline-block;padding:12px 18px;margin:0 0 10px 0;background:#1d4ed8;color:#f8fafc;font-weight:700;font-size:14px;text-decoration:none;">Open Smart TV Clock (${escapeHtml(code)})</a>`,
    '</div>',
    '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
    `One-time reactivation note for saved table ${escapeHtml(code)}. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
    '</p>',
    '</div>',
  ].join('');
  const text = [
    'SMARTER.POKER 1-TAP HOST TABLE ROLLOVER',
    `${eventLabel} (Table ${code})`,
    '',
    `Hi ${hostName}, roll over your next game night or launch your Smart TV clock in one tap:`,
    `- 1-Tap Schedule Next Game: ${rolloverUrl}`,
    `- Open Smart TV Clock: ${tvClockUrl}`,
    '',
    `One-Click Unsubscribe: ${unsubscribeUrl}`,
    FOOTER_POSTAL_LINE,
  ].join('\n');

  const mailRes = await sendTransactionalEmail({
    to: cleanEmail,
    subject,
    html,
    text,
    idempotencyKey: `growth-dormant-reactivation-21d-${host.id}`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    fetchImpl,
  });

  return { emailSent: Boolean(mailRes?.ok), rolloverUrl, tvClockUrl };
}

export async function runGrowthEventLifecycle(
  supabase,
  {
    dryRun = false,
    now = new Date(),
    referenceDate = null,
    fetchImpl = globalThis.fetch,
    notifyFn = null,
    skipAutonomousOutreach = false,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'Database Service Unavailable' };
  }

  const lifecycleStartedMs = Date.now();
  const effectiveNow = referenceDate || now;
  const refDate = effectiveNow instanceof Date ? effectiveNow : new Date(effectiveNow);
  if (!dryRun && !inSendHours(null, refDate)) {
    await runClubJaqk24x7FloorHeartbeatFromHub(supabase).catch(() => null);
    return {
      ok: true,
      dryRun: false,
      heldQuietHours: true,
      rollcallCandidates: 0,
      rollcallClaimed: 0,
      rollcallEmailsSent: 0,
      rollcallSmsSent: 0,
      recapCandidates: 0,
      recapClaimed: 0,
      recapEmailsSent: 0,
      step1RecoveryCandidates: 0,
      step1RecoveryNudgesSent: 0,
      nurtureD2Candidates: 0,
      nurtureD2EmailsSent: 0,
      nurtureD7Candidates: 0,
      nurtureD7EmailsSent: 0,
      guestRecapCandidates: 0,
      guestRecapEmailsSent: 0,
      preAnniversaryCandidates: 0,
      preAnniversaryCloneEmailsSent: 0,
      dormantReactivationCandidates: 0,
      dormantReactivationsSent: 0,
    };
  }

  const deadlineMs = Date.now() + 42_000;
  let deadlineReached = false;

  // Always compute lifecycle calendar dates in America/Chicago so evening runs
  // (6:00 PM - 7:59 PM CT) never treat tonight's poker game date as yesterdayIso.
  const ctParts = getChicagoCalendarParts(refDate);
  const todayIso = ctParts.isoDate;
  const tomorrowIso = addCalendarDaysIso(todayIso, 1);
  const dayAfterIso = addCalendarDaysIso(todayIso, 2);
  const yesterdayIso = addCalendarDaysIso(todayIso, -1);
  const nowIso = refDate.toISOString();

  const step1Upper24hIso = new Date(refDate.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const step1Lower96hIso = new Date(refDate.getTime() - 96 * 60 * 60 * 1000).toISOString();
  const d2UpperIso = new Date(refDate.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const d2LowerIso = new Date(refDate.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const d7UpperIso = d2LowerIso;
  const d7LowerIso = new Date(refDate.getTime() - 21 * 24 * 60 * 60 * 1000).toISOString();
  const plus45Iso = addCalendarDaysIso(todayIso, 45);
  const plus44Iso = addCalendarDaysIso(todayIso, 44);
  const plus43Iso = addCalendarDaysIso(todayIso, 43);
  const preAnnivCycleYear = plus45Iso.slice(0, 4);
  const preAnnivTargetMonthDays = new Set([
    plus45Iso.slice(5, 10),
    plus44Iso.slice(5, 10),
    plus43Iso.slice(5, 10),
  ]);
  const preAnnivMaxPastDateIso = addCalendarDaysIso(todayIso, -250);
  const dormant21dCutoffIso = new Date(refDate.getTime() - 21 * 24 * 60 * 60 * 1000).toISOString();

  const [
    { data: rollcallRows, error: rollErr },
    { data: recapRows, error: recapErr },
    step1RecoveryRes,
    nurtureD2Res,
    nurtureD7Res,
    guestByDateRes,
    preAnniversaryRes,
    dormantHostsRes,
    circuitBreaker,
  ] = await Promise.all([
    supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, vertical, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, event_date, seat_status, rollcall_reminded_at, triage_status, roster_quarantined_at, tool_config'
      )
      .gte('event_date', todayIso)
      .lte('event_date', dayAfterIso)
      .eq('seat_status', 'confirmed')
      .is('rollcall_reminded_at', null)
      .order('event_date', { ascending: true })
      .limit(50),
    supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, vertical, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, event_date, expected_players, recap_sent_at, triage_status, roster_quarantined_at, tool_config'
      )
      .is('parent_table_code', null)
      .eq('event_date', yesterdayIso)
      .is('recap_sent_at', null)
      .order('created_at', { ascending: true })
      .limit(50),
    Promise.resolve()
      .then(() => {
        let q = supabase
          .from('growth_captured_leads')
          .select(
            'id, table_code, parent_table_code, vertical, role_type, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, step_completed, step1_recovery_sent_at, event_date, converted_user_id, triage_status, roster_quarantined_at, tool_config, created_at'
          )
          .eq('step_completed', 1)
          .is('step1_recovery_sent_at', null)
          .is('event_date', null)
          .is('converted_user_id', null)
          .is('parent_table_code', null);
        if (typeof q.neq === 'function') {
          q = q.neq('triage_status', 'suppressed').neq('vertical', 'online_players');
        }
        if (typeof q.not === 'function') {
          q = q.not('role_type', 'in', '("table_player","player","sponsor","online_player")');
        }
        return q
          .lte('created_at', step1Upper24hIso)
          .gte('created_at', step1Lower96hIso)
          .order('created_at', { ascending: true })
          .limit(25);
      })
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select('id, table_code, vertical, email, phone_e164, contact_key, display_name, step_completed, step1_recovery_sent_at, converted_user_id, triage_status, roster_quarantined_at, tool_config')
          .eq('step_completed', 1)
          .is('converted_user_id', null)
          .is('parent_table_code', null)
          .is('tool_config->>nurtureD2SentAt', null)
          .gte('created_at', d2LowerIso)
          .lte('created_at', d2UpperIso)
          .order('created_at', { ascending: true })
          .limit(35)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select('id, table_code, vertical, email, phone_e164, contact_key, display_name, step_completed, converted_user_id, triage_status, roster_quarantined_at, tool_config')
          .eq('step_completed', 1)
          .is('converted_user_id', null)
          .is('parent_table_code', null)
          .is('tool_config->>nurtureD7SentAt', null)
          .gte('created_at', d7LowerIso)
          .lte('created_at', d7UpperIso)
          .order('created_at', { ascending: true })
          .limit(35)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select('id, table_code, parent_table_code, vertical, email, phone_e164, contact_key, display_name, event_date, converted_user_id, triage_status, roster_quarantined_at, tool_config')
          .not('parent_table_code', 'is', null)
          .is('converted_user_id', null)
          .is('tool_config->>guestRecapSentAt', null)
          .eq('event_date', yesterdayIso)
          .limit(50)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select('id, table_code, vertical, email, phone_e164, contact_key, display_name, organization_name, event_date, triage_status, roster_quarantined_at, tool_config')
          .is('parent_table_code', null)
          .not('event_date', 'is', null)
          .lte('event_date', preAnnivMaxPastDateIso)
          .order('event_date', { ascending: false })
          .limit(80)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select(
            'id, table_code, parent_table_code, vertical, role_type, email, phone_e164, contact_key, display_name, organization_name, converted_user_id, triage_status, roster_quarantined_at, dormant_reactivation_sent_at, tool_config, created_at, updated_at'
          )
          .is('parent_table_code', null)
          // in-list: bounded 2 opted-in host verticals (home_games + bar_leagues)
          .in('vertical', ['home_games', 'bar_leagues'])
          .is('dormant_reactivation_sent_at', null)
          .lte('updated_at', dormant21dCutoffIso)
          .order('updated_at', { ascending: true })
          .limit(30)
      )
      .then(async (res) => {
        if (!res?.error) return res;
        return supabase
          .from('growth_captured_leads')
          .select(
            'id, table_code, parent_table_code, vertical, role_type, email, phone_e164, contact_key, display_name, organization_name, converted_user_id, triage_status, roster_quarantined_at, tool_config, created_at, updated_at'
          )
          .is('parent_table_code', null)
          // in-list: bounded 2 opted-in host verticals (home_games + bar_leagues)
          .in('vertical', ['home_games', 'bar_leagues'])
          .lte('updated_at', dormant21dCutoffIso)
          .order('updated_at', { ascending: true })
          .limit(30);
      })
      .catch(() => ({ data: [], error: null })),
    checkGrowthDeliverabilityCircuitBreaker(supabase, { referenceDate: refDate }),
  ]);

  if (rollErr || recapErr) {
    return {
      ok: false,
      error: (rollErr || recapErr)?.message || 'Lifecycle Query Failed',
    };
  }

  // Phase 11 #19: Check parent table roster quarantine before automated guest blasts
  const parentTableCodesToCheck = [
    ...new Set(
      [
        ...(Array.isArray(rollcallRows) ? rollcallRows.map((r) => r?.parent_table_code) : []),
        ...(!guestByDateRes?.error && Array.isArray(guestByDateRes?.data)
          ? guestByDateRes.data.map((g) => g?.parent_table_code)
          : []),
        ...(Array.isArray(recapRows) ? recapRows.map((h) => h?.table_code) : []),
      ].filter(Boolean)
    ),
  ].slice(0, 50);

  const quarantinedTableSet = new Set();
  for (const h of Array.isArray(recapRows) ? recapRows : []) {
    if (h?.table_code && h?.roster_quarantined_at) {
      quarantinedTableSet.add(h.table_code);
    }
  }
  if (parentTableCodesToCheck.length > 0) {
    try {
      const { data: qHostRows, error: qHostErr } = await supabase
        .from('growth_captured_leads')
        .select('table_code, roster_quarantined_at, bounce_count')
        .is('parent_table_code', null)
        // in-list: bounded max 50 parent table codes checked for roster quarantine
        .in('table_code', parentTableCodesToCheck.slice(0, 50));
      if (!qHostErr && Array.isArray(qHostRows)) {
        for (const qRow of qHostRows) {
          if (qRow?.table_code && (qRow.roster_quarantined_at || Number(qRow.bounce_count || 0) >= 2)) {
            quarantinedTableSet.add(qRow.table_code);
          }
        }
      }
    } catch {
      /* fail-soft roster quarantine check */
    }
  }

  const coldNurturesPaused = Boolean(circuitBreaker?.tripped);

  const eligibleRollcalls = (Array.isArray(rollcallRows) ? rollcallRows : []).filter(
    (r) =>
      r?.event_date &&
      r.event_date >= todayIso &&
      r.event_date <= tomorrowIso &&
      !r?.roster_quarantined_at &&
      !(r?.parent_table_code && quarantinedTableSet.has(r.parent_table_code)) &&
      !r?.tool_config?.isSyntheticProbe &&
      r?.triage_status !== 'suppressed'
  );
  const eligibleRecaps = (Array.isArray(recapRows) ? recapRows : []).filter(
    (r) => !r?.tool_config?.isSyntheticProbe && r?.triage_status !== 'suppressed'
  );
  const NON_ORGANIZER_RECOVERY_ROLES = new Set([
    'table_player',
    'player',
    'sponsor',
    'online_player',
  ]);
  const eligibleStep1Recovery = coldNurturesPaused
    ? []
    : (
        !step1RecoveryRes?.error && Array.isArray(step1RecoveryRes?.data) ? step1RecoveryRes.data : []
      )
        .filter((r) => {
          if (!r?.id || Number(r.step_completed) !== 1) return false;
          if (r.step1_recovery_sent_at || r.event_date || r.roster_quarantined_at) return false;
          // Someone who asked for a demo is waiting for a person, not for a drip email.
          if (hasCommanderDemoRequest(r)) return false;
          if (r.converted_user_id || r.parent_table_code) return false;
          if (isScrapedColdLead(r)) return false;
          if (r.vertical === 'online_players') return false;
          if (r.triage_status === 'suppressed' || r.tool_config?.triageStatus === 'suppressed') {
            return false;
          }
          if (r.tool_config?.isSyntheticProbe === true || isSyntheticGrowthRecord(r)) return false;
          const cleanRole = String(r.role_type || '').trim().toLowerCase();
          if (NON_ORGANIZER_RECOVERY_ROLES.has(cleanRole)) return false;
          const hasEmail = typeof r.email === 'string' && r.email.includes('@');
          const hasOptedInPhone = Boolean(r.phone_e164 && r.sms_opt_in === true);
          if (!hasEmail && !hasOptedInPhone) return false;
          if (r.created_at && (r.created_at > step1Upper24hIso || r.created_at < step1Lower96hIso)) {
            return false;
          }
          return !isSyntheticOrInternalLeadContact({
            email: r.email,
            displayName: r.display_name,
            organizationName: r.organization_name,
            userId: r.converted_user_id,
            ownerUserId: OWNER_USER_ID,
          });
        })
        .slice(0, 25);

  const step1CandidateIdSet = new Set(eligibleStep1Recovery.map((r) => r.id));
  const receivedStep1RecoveryWithin24h = (row) => {
    const recIso = row?.step1_recovery_sent_at || row?.tool_config?.step1RecoverySentAt;
    if (!recIso) return false;
    const recMs = Date.parse(String(recIso));
    return Number.isFinite(recMs) && refDate.getTime() - recMs < 24 * 60 * 60 * 1000;
  };

  const eligibleNurtureD2 = coldNurturesPaused
    ? []
    : (
        !nurtureD2Res?.error && Array.isArray(nurtureD2Res?.data) ? nurtureD2Res.data : []
      ).filter(
        (r) =>
          typeof r?.email === 'string' &&
          r.email.includes('@') &&
          !r?.roster_quarantined_at &&
          !isScrapedColdLead(r) &&
          !hasCommanderDemoRequest(r) &&
          !r?.tool_config?.nurtureD2SentAt &&
          !r?.tool_config?.isSyntheticProbe &&
          !isSyntheticGrowthRecord(r) &&
          !step1CandidateIdSet.has(r.id) &&
          !receivedStep1RecoveryWithin24h(r) &&
          r?.triage_status !== 'suppressed' &&
          r?.tool_config?.triageStatus !== 'suppressed'
      );
  const eligibleNurtureD7 = coldNurturesPaused
    ? []
    : (
        !nurtureD7Res?.error && Array.isArray(nurtureD7Res?.data) ? nurtureD7Res.data : []
      ).filter(
        (r) =>
          typeof r?.email === 'string' &&
          r.email.includes('@') &&
          !r?.roster_quarantined_at &&
          !isScrapedColdLead(r) &&
          !hasCommanderDemoRequest(r) &&
          !r?.tool_config?.nurtureD7SentAt &&
          !r?.tool_config?.isSyntheticProbe &&
          r?.triage_status !== 'suppressed' &&
          r?.tool_config?.triageStatus !== 'suppressed'
      );

  // Phase 11 #18: 45-Day Pre-Anniversary 1-Click Clone Candidates
  const eligiblePreAnniversary = coldNurturesPaused
    ? []
    : (
        !preAnniversaryRes?.error && Array.isArray(preAnniversaryRes?.data)
          ? preAnniversaryRes.data
          : []
      )
        .filter((r) => {
          if (!r?.id || !r?.table_code || !r?.event_date || r.roster_quarantined_at) return false;
          if (typeof r.email !== 'string' || !r.email.includes('@')) return false;
          if (r.triage_status === 'suppressed' || r.tool_config?.triageStatus === 'suppressed') {
            return false;
          }
          if (r.tool_config?.isSyntheticProbe === true || isSyntheticGrowthRecord(r)) return false;
          if (String(r.tool_config?.preAnniversaryCloneCycle || '') === preAnnivCycleYear) {
            return false;
          }
          const monthDay = String(r.event_date).slice(5, 10);
          return preAnnivTargetMonthDays.has(monthDay);
        })
        .slice(0, 20);

  // Phase 15: +21-Day Dormant Host Reactivation (strictly real opted-in home_games / bar_leagues, NEVER autoScraped cold leads!)
  const dormant21dCutoffMs = refDate.getTime() - 21 * 24 * 60 * 60 * 1000;
  const eligibleDormantHosts = coldNurturesPaused
    ? []
    : (
        !dormantHostsRes?.error && Array.isArray(dormantHostsRes?.data)
          ? dormantHostsRes.data
          : []
      )
        .filter((lead) => {
          if (!lead?.id || !lead?.table_code || lead.parent_table_code || lead.roster_quarantined_at) {
            return false;
          }
          if (!(!isScrapedColdLead(lead))) return false;
          if (!['home_games', 'bar_leagues'].includes(String(lead.vertical || '').trim())) {
            return false;
          }
          if (typeof lead.email !== 'string' || !lead.email.trim().includes('@')) return false;
          if (lead.dormant_reactivation_sent_at != null || lead.tool_config?.dormantReactivationSentAt) {
            return false;
          }
          const cleanRole = String(lead.role_type || '').trim().toLowerCase();
          if (NON_ORGANIZER_RECOVERY_ROLES.has(cleanRole)) return false;
          if (lead.triage_status === 'suppressed' || lead.tool_config?.triageStatus === 'suppressed') {
            return false;
          }
          if (lead.tool_config?.isSyntheticProbe === true || isSyntheticGrowthRecord(lead)) {
            return false;
          }
          const lastActivityIso = lead.updated_at || lead.created_at || null;
          if (!lastActivityIso) return false;
          const lastActivityMs = Date.parse(String(lastActivityIso));
          if (!Number.isFinite(lastActivityMs) || lastActivityMs > dormant21dCutoffMs) {
            return false;
          }
          return !isSyntheticOrInternalLeadContact({
            email: lead.email,
            displayName: lead.display_name,
            organizationName: lead.organization_name,
            userId: lead.converted_user_id,
            ownerUserId: OWNER_USER_ID,
          });
        })
        .slice(0, 15);

  const guestMap = new Map();
  for (const g of !guestByDateRes?.error && Array.isArray(guestByDateRes?.data) ? guestByDateRes.data : []) {
    if (
      g?.id &&
      g?.parent_table_code &&
      !quarantinedTableSet.has(g.parent_table_code) &&
      !g?.roster_quarantined_at &&
      typeof g.email === 'string' &&
      g.email.includes('@') &&
      !g?.tool_config?.guestRecapSentAt &&
      !g?.tool_config?.isSyntheticProbe &&
      g?.triage_status !== 'suppressed'
    ) {
      guestMap.set(g.id, g);
    }
  }
  const hostCodesYesterday = [
    ...new Set(
      eligibleRecaps
        .map((h) => h.table_code)
        .filter((code) => code && !quarantinedTableSet.has(code))
    ),
  ].slice(0, 50);
  if (hostCodesYesterday.length > 0) {
    try {
      const { data: hostGuests, error: hgErr } = await supabase
        .from('growth_captured_leads')
        .select('id, table_code, parent_table_code, vertical, email, phone_e164, contact_key, display_name, converted_user_id, triage_status, roster_quarantined_at, tool_config')
        // in-list: bounded max 50 host table codes from yesterday's recaps
        .in('parent_table_code', hostCodesYesterday)
        .is('converted_user_id', null)
        .is('tool_config->>guestRecapSentAt', null)
        .limit(80);
      if (!hgErr && Array.isArray(hostGuests)) {
        for (const g of hostGuests) {
          if (
            g?.id &&
            g?.parent_table_code &&
            !quarantinedTableSet.has(g.parent_table_code) &&
            !g?.roster_quarantined_at &&
            typeof g.email === 'string' &&
            g.email.includes('@') &&
            !g?.tool_config?.guestRecapSentAt &&
            !g?.tool_config?.isSyntheticProbe &&
            g?.triage_status !== 'suppressed'
          ) {
            guestMap.set(g.id, g);
          }
        }
      }
    } catch {
      /* optional secondary guest lookup */
    }
  }
  const eligibleGuestRecaps = [...guestMap.values()].slice(0, 60);

  if (dryRun) {
    const dryTrialRetention = await runCommanderTrialRetentionAutopilot(supabase, {
      dryRun: true,
      referenceDate: refDate,
      fetchImpl,
      notifyFn,
    }).catch(() => ({ ok: true, dryRun: true, day5StalledRescuesSent: 0, day21ValueReceiptsSent: 0 }));

    return {
      ok: true,
      dryRun: true,
      chicagoDate: todayIso,
      circuitBreaker,
      coldNurturesPaused,
      rollcallCandidates: eligibleRollcalls.length,
      recapCandidates: eligibleRecaps.length,
      step1RecoveryCandidates: eligibleStep1Recovery.length,
      step1RecoveryNudgesSent: 0,
      nurtureD2Candidates: eligibleNurtureD2.length,
      nurtureD7Candidates: eligibleNurtureD7.length,
      guestRecapCandidates: eligibleGuestRecaps.length,
      preAnniversaryCandidates: eligiblePreAnniversary.length,
      preAnniversaryCloneEmailsSent: 0,
      dormantReactivationCandidates: eligibleDormantHosts.length,
      dormantReactivationsSent: 0,
      rollcallEmailsSent: 0,
      rollcallSmsSent: 0,
      recapEmailsSent: 0,
      nurtureD2EmailsSent: 0,
      nurtureD7EmailsSent: 0,
      guestRecapEmailsSent: 0,
      trialRetentionAutopilot: dryTrialRetention,
    };
  }

  let rollcallClaimed = 0;
  let rollcallEmailsSent = 0;
  let rollcallSmsSent = 0;

  for (const row of eligibleRollcalls) {
    if (Date.now() >= deadlineMs) {
      deadlineReached = true;
      break;
    }
    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ rollcall_reminded_at: nowIso, updated_at: nowIso })
      .eq('id', row.id)
      .is('rollcall_reminded_at', null)
      .select('id');
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) {
      continue;
    }
    rollcallClaimed += 1;
    const sent = await sendRollCallMessage(supabase, row, { fetchImpl });
    if (sent.emailSent) rollcallEmailsSent += 1;
    if (sent.smsSent) rollcallSmsSent += 1;
    if (!sent.emailSent && !sent.smsSent && !sent.suppressed) {
      const { data: rbData, error: rbErr } = await supabase
        .from('growth_captured_leads')
        .update({ rollcall_reminded_at: null, updated_at: nowIso })
        .eq('id', row.id)
        .select('id');
      if (rbErr) void rbData;
    }
  }

  let recapClaimed = 0;
  let recapEmailsSent = 0;
  let recapSmsSent = 0;

  for (const host of eligibleRecaps) {
    if (Date.now() >= deadlineMs) {
      deadlineReached = true;
      break;
    }
    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ recap_sent_at: nowIso, updated_at: nowIso })
      .eq('id', host.id)
      .is('recap_sent_at', null)
      .select('id');
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) {
      continue;
    }
    recapClaimed += 1;
    const sent = await sendHostRecapMessage(supabase, host, { fetchImpl });
    if (sent.emailSent) recapEmailsSent += 1;
    if (sent.smsSent) recapSmsSent += 1;
    if (sent.emailSent || sent.smsSent) {
      try {
        const clockRecapUpd = supabase
          .from('growth_live_clocks')
          .update({ last_recap_at: nowIso, updated_at: nowIso })
          .eq('table_code', host.table_code)
          .select('table_code');
        const op =
          clockRecapUpd && typeof clockRecapUpd.limit === 'function'
            ? clockRecapUpd.limit(1)
            : clockRecapUpd;
        await Promise.resolve(op).catch(() => null);
      } catch {
        /* best-effort clock last_recap_at stamp */
      }
    }
    if (!sent.emailSent && !sent.smsSent && !sent.suppressed) {
      const { data: rbData, error: rbErr } = await supabase
        .from('growth_captured_leads')
        .update({ recap_sent_at: null, updated_at: nowIso })
        .eq('id', host.id)
        .select('id');
      if (rbErr) void rbData;
    }
  }

  let step1RecoveryNudgesSent = 0;
  const step1RecoveredIdsThisTick = new Set();
  for (const lead of eligibleStep1Recovery) {
    if (Date.now() >= deadlineMs) {
      deadlineReached = true;
      break;
    }
    if (await isContactSuppressed(supabase, lead.email, lead.phone_e164)) {
      continue;
    }
    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ step1_recovery_sent_at: nowIso, updated_at: nowIso })
      .eq('id', lead.id)
      .is('step1_recovery_sent_at', null)
      .select('id');
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) continue;

    const sent = await sendStep1AbandonedRecoveryNudge(supabase, lead, {
      fetchImpl,
      refDate,
    });
    if (sent.emailSent || sent.smsSent) {
      step1RecoveryNudgesSent += 1;
      step1RecoveredIdsThisTick.add(lead.id);
    } else if (!sent.suppressed) {
      const { data: rbData, error: rbErr } = await supabase
        .from('growth_captured_leads')
        .update({ step1_recovery_sent_at: null, updated_at: nowIso })
        .eq('id', lead.id)
        .select('id');
      if (rbErr) void rbData;
    }
  }

  let nurtureD2EmailsSent = 0;
  for (const lead of eligibleNurtureD2) {
    if (Date.now() >= deadlineMs) {
      deadlineReached = true;
      break;
    }
    if (step1RecoveredIdsThisTick.has(lead.id) || receivedStep1RecoveryWithin24h(lead)) {
      continue;
    }
    const prevTc =
      lead.tool_config && typeof lead.tool_config === 'object' && !Array.isArray(lead.tool_config)
        ? lead.tool_config
        : {};
    const nextTc = {
      ...prevTc,
      nurtureD2SentAt: nowIso,
    };
    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ tool_config: nextTc, updated_at: nowIso })
      .eq('id', lead.id)
      .is('tool_config->>nurtureD2SentAt', null)
      .select('id');
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) continue;
    const sent = await sendStep1NurtureDripMessage(supabase, lead, 2, { fetchImpl });
    if (sent.emailSent) nurtureD2EmailsSent += 1;
    if (!sent.emailSent && !sent.suppressed) {
      const rollbackTc = { ...prevTc, nurtureD2SentAt: null };
      const { data: rbData, error: rbErr } = await supabase
        .from('growth_captured_leads')
        .update({ tool_config: rollbackTc, updated_at: nowIso })
        .eq('id', lead.id)
        .select('id');
      if (rbErr) void rbData;
    }
  }

  let nurtureD7EmailsSent = 0;
  for (const lead of eligibleNurtureD7) {
    if (Date.now() >= deadlineMs) {
      deadlineReached = true;
      break;
    }
    const prevTc =
      lead.tool_config && typeof lead.tool_config === 'object' && !Array.isArray(lead.tool_config)
        ? lead.tool_config
        : {};
    const nextTc = {
      ...prevTc,
      nurtureD7SentAt: nowIso,
    };
    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ tool_config: nextTc, updated_at: nowIso })
      .eq('id', lead.id)
      .is('tool_config->>nurtureD7SentAt', null)
      .select('id');
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) continue;
    const sent = await sendStep1NurtureDripMessage(supabase, lead, 7, { fetchImpl });
    if (sent.emailSent) nurtureD7EmailsSent += 1;
    if (!sent.emailSent && !sent.suppressed) {
      const rollbackTc = { ...prevTc, nurtureD7SentAt: null };
      const { data: rbData, error: rbErr } = await supabase
        .from('growth_captured_leads')
        .update({ tool_config: rollbackTc, updated_at: nowIso })
        .eq('id', lead.id)
        .select('id');
      if (rbErr) void rbData;
    }
  }

  let guestRecapEmailsSent = 0;
  for (const guest of eligibleGuestRecaps) {
    if (Date.now() >= deadlineMs) {
      deadlineReached = true;
      break;
    }
    const prevTc =
      guest.tool_config && typeof guest.tool_config === 'object' && !Array.isArray(guest.tool_config)
        ? guest.tool_config
        : {};
    const nextTc = {
      ...prevTc,
      guestRecapSentAt: nowIso,
    };
    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ tool_config: nextTc, updated_at: nowIso })
      .eq('id', guest.id)
      .is('tool_config->>guestRecapSentAt', null)
      .select('id');
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) continue;
    const sent = await sendGuestRecapMessage(supabase, guest, { fetchImpl });
    if (sent.emailSent) guestRecapEmailsSent += 1;
    if (!sent.emailSent && !sent.suppressed) {
      const rollbackTc = { ...prevTc, guestRecapSentAt: null };
      const { data: rbData, error: rbErr } = await supabase
        .from('growth_captured_leads')
        .update({ tool_config: rollbackTc, updated_at: nowIso })
        .eq('id', guest.id)
        .select('id');
      if (rbErr) void rbData;
    }
  }

  let preAnniversaryCloneEmailsSent = 0;
  for (const host of eligiblePreAnniversary) {
    if (Date.now() >= deadlineMs) {
      deadlineReached = true;
      break;
    }
    const prevTc =
      host.tool_config && typeof host.tool_config === 'object' && !Array.isArray(host.tool_config)
        ? host.tool_config
        : {};
    const nextTc = {
      ...prevTc,
      preAnniversaryCloneCycle: preAnnivCycleYear,
      preAnniversaryCloneSentAt: nowIso,
    };
    const { data: claimed, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ tool_config: nextTc, updated_at: nowIso })
      .eq('id', host.id)
      .select('id');
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) continue;
    const sent = await sendPreAnniversaryCloneDripMessage(supabase, host, {
      annivYear: preAnnivCycleYear,
      fetchImpl,
    });
    if (sent.emailSent) preAnniversaryCloneEmailsSent += 1;
    if (!sent.emailSent && !sent.suppressed) {
      const rollbackTc = { ...prevTc };
      delete rollbackTc.preAnniversaryCloneCycle;
      delete rollbackTc.preAnniversaryCloneSentAt;
      const { data: rbData, error: rbErr } = await supabase
        .from('growth_captured_leads')
        .update({ tool_config: rollbackTc, updated_at: nowIso })
        .eq('id', host.id)
        .select('id');
      if (rbErr) void rbData;
    }
  }

  let dormantReactivationsSent = 0;
  for (const host of eligibleDormantHosts) {
    if (Date.now() >= deadlineMs) {
      deadlineReached = true;
      break;
    }
    if (isScrapedColdLead(host)) continue;
    const prevTc =
      host.tool_config && typeof host.tool_config === 'object' && !Array.isArray(host.tool_config)
        ? host.tool_config
        : {};
    const nextTc = {
      ...prevTc,
      dormantReactivationSentAt: nowIso,
    };
    let claimed = null;
    let claimErr = null;
    try {
      let claimQ = supabase
        .from('growth_captured_leads')
        .update({
          dormant_reactivation_sent_at: nowIso,
          tool_config: nextTc,
          updated_at: nowIso,
        })
        .eq('id', host.id);
      if (typeof claimQ?.is === 'function') {
        claimQ = claimQ.is('dormant_reactivation_sent_at', null);
      }
      const res = await claimQ.select('id');
      claimed = res?.data;
      claimErr = res?.error;
    } catch (e) {
      claimErr = e;
    }
    if (claimErr) {
      const fallbackRes = await Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .update({ tool_config: nextTc, updated_at: nowIso })
          .eq('id', host.id)
          .select('id')
      ).catch((e) => ({ data: null, error: e }));
      claimed = fallbackRes?.data;
      claimErr = fallbackRes?.error;
    }
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) continue;

    const sent = await sendDormantHostReactivationMessage(supabase, host, { fetchImpl });
    if (sent.emailSent) {
      dormantReactivationsSent += 1;
    } else if (!sent.suppressed) {
      const rollbackTc = { ...prevTc };
      delete rollbackTc.dormantReactivationSentAt;
      await Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .update({
            dormant_reactivation_sent_at: null,
            tool_config: rollbackTc,
            updated_at: nowIso,
          })
          .eq('id', host.id)
          .select('id')
      ).catch(() => null);
    }
  }

  // Phase 11 #27: 24/7 Club JAQK floor heartbeat (best-effort, non-blocking)
  await runClubJaqk24x7FloorHeartbeatFromHub(supabase).catch(() => null);

  // Phase 18 #5c: 7-Day Behavior-Triggered Organizer Activation Autopilot (strictly non-cold opted-in organizers)
  const activationAutopilot = coldNurturesPaused
    ? { ok: true, skippedPaused: true, sent4hCount: 0, sent24hCount: 0, sentViralCount: 0 }
    : await runOrganizerActivationAutopilot(supabase, {
        dryRun,
        referenceDate: refDate,
        fetchImpl,
      }).catch(() => ({ ok: false, sent4hCount: 0, sent24hCount: 0, sentViralCount: 0 }));

  // Phase 24 Item 7: Recover any valid owner_approval_required drafts previously stranded in `skipped`
  const strandedDraftRecovery = await recoverStrandedOwnerApprovalDrafts(supabase, {
    dryRun,
    nowIso,
  }).catch(() => ({ ok: false, scannedCount: 0, recoveredCount: 0, disqualifiedCount: 0 }));

  // Phase 12/15: Zero-human-intervention Touch-1, Day-4 Touch-2 & +10d Touch-3 outreach dispatch
  const autonomousOutreach = skipAutonomousOutreach
    ? null
    : await runAutonomousLeadOutreachAndFollowups(supabase, {
        dryRun,
        referenceDate: refDate,
        maxTouch1: 12,
        maxTouch2: 8,
        maxTouch3: 6,
        fetchImpl,
      }).catch(() => ({ ok: false, touch1SentCount: 0, touch2SentCount: 0, touch3SentCount: 0 }));

  // Phase 18 #6c / #6d: Allow growth-events (:14/:44) to trigger:
  //   1) Scheduled 8 AM / 12 PM / 5 PM CT digest fallback (deduped durably via digestSlotKey)
  //   2) Daily 7:30-7:59 AM CT Pre-Market Health & Link Self-Test (deduped once/day)
  //   3) Sunday 7:00-9:59 PM CT Weekly Executive Funnel P&L Scorecard (deduped once/Sunday)
  //   4) Upcoming 10-Min Setup Call T-2h reminders (idempotent per booked lead)
  let scheduledDigestCheck = null;
  if (!dryRun && getScheduledOwnerLeadDigestSlotCt(refDate).allowed) {
    scheduledDigestCheck = await maybeTriggerScheduledOwnerDigestFromEvents(supabase, {
      referenceDate: refDate,
      fetchImpl,
      autonomousOutreach,
    }).catch(() => null);
  }

  const setupCallReminders = await dispatchUpcomingSetupCallReminders(supabase, {
    dryRun,
    referenceDate: refDate,
    fetchImpl,
  }).catch(() => ({ ok: false, remindersSentCount: 0 }));

  const postGalaSaveTheDateRecaps = coldNurturesPaused
    ? { ok: true, skippedPaused: true, candidatesCount: 0, sentCount: 0 }
    : await dispatchPostGalaSaveTheDateRecaps(supabase, {
        dryRun,
        referenceDate: refDate,
        fetchImpl,
      }).catch(() => ({ ok: false, candidatesCount: 0, sentCount: 0 }));

  const trialRetentionAutopilot = await runCommanderTrialRetentionAutopilot(supabase, {
    dryRun,
    referenceDate: refDate,
    fetchImpl,
    notifyFn,
  }).catch(() => ({ ok: false, day5StalledRescuesSent: 0, day21ValueReceiptsSent: 0 }));

  let preMarketSelfTest = null;
  let weeklyExecutiveScorecard = null;
  const ctPartsNow = getChicagoCalendarParts(refDate);
  const ctWeekdayNow = getChicagoWeekdayShort(refDate);
  if (!dryRun && ctPartsNow.hour === 7 && ctPartsNow.minute >= 30) {
    preMarketSelfTest = await maybeRunScheduledWatchdogCheck(supabase, {
      cronKey: 'growth-premarket-selftest',
      dayKey: ctPartsNow.isoDate,
      scorecard: false,
      referenceDate: refDate,
      fetchImpl,
    }).catch(() => null);
  }
  if (!dryRun && ctWeekdayNow === 'Sun' && ctPartsNow.hour >= 19 && ctPartsNow.hour <= 21) {
    weeklyExecutiveScorecard = await maybeRunScheduledWatchdogCheck(supabase, {
      cronKey: 'growth-weekly-scorecard',
      dayKey: ctPartsNow.isoDate,
      scorecard: true,
      referenceDate: refDate,
      fetchImpl,
    }).catch(() => null);
  }

  try {
    const q = supabase.from('cron_health_log');
    if (q && typeof q.upsert === 'function') {
      const recordedIso = new Date().toISOString();
      const elapsedDurationMs = Math.max(0, Date.now() - lifecycleStartedMs);
      const ups = q.upsert(
        {
          cron_name: 'growth-event-reminders',
          last_run_at: recordedIso,
          last_status: 'success',
          last_duration_ms: elapsedDurationMs,
          error_message: null,
          metadata: {
            recordedAt: recordedIso,
            durationMs: elapsedDurationMs,
            chicagoDate: todayIso,
            deadlineReached,
            coldNurturesPaused,
            circuitBreaker,
            rollcallCandidates: eligibleRollcalls.length,
            rollcallEmailsSent,
            rollcallSmsSent,
            recapCandidates: eligibleRecaps.length,
            recapEmailsSent,
            recapSmsSent,
            step1RecoveryCandidates: eligibleStep1Recovery.length,
            step1RecoveryNudgesSent,
            nurtureD2EmailsSent,
            nurtureD7EmailsSent,
            guestRecapEmailsSent,
            preAnniversaryCandidates: eligiblePreAnniversary.length,
            preAnniversaryCloneEmailsSent,
            dormantReactivationCandidates: eligibleDormantHosts.length,
            dormantReactivationsSent,
          },
        },
        { onConflict: 'cron_name' }
      );
      const op = ups && typeof ups.select === 'function' ? ups.select('cron_name') : ups;
      await Promise.resolve(op).catch(() => null);
    }
  } catch {
    /* fail-open telemetry write */
  }

  return {
    ok: true,
    dryRun: false,
    chicagoDate: todayIso,
    deadlineReached,
    circuitBreaker,
    coldNurturesPaused,
    rollcallCandidates: eligibleRollcalls.length,
    rollcallClaimed,
    rollcallEmailsSent,
    rollcallSmsSent,
    postGalaSaveTheDateRecaps,
    postGalaSaveTheDateSent: Number(postGalaSaveTheDateRecaps?.sentCount || 0),
    recapCandidates: eligibleRecaps.length,
    recapClaimed,
    recapEmailsSent,
    recapSmsSent,
    step1RecoveryCandidates: eligibleStep1Recovery.length,
    step1RecoveryNudgesSent,
    nurtureD2Candidates: eligibleNurtureD2.length,
    nurtureD2EmailsSent,
    nurtureD7Candidates: eligibleNurtureD7.length,
    nurtureD7EmailsSent,
    guestRecapCandidates: eligibleGuestRecaps.length,
    guestRecapEmailsSent,
    preAnniversaryCandidates: eligiblePreAnniversary.length,
    preAnniversaryCloneEmailsSent,
    dormantReactivationCandidates: eligibleDormantHosts.length,
    dormantReactivationsSent,
    activationAutopilot,
    trialRetentionAutopilot,
    strandedDraftRecovery,
    recoveredStrandedDraftsCount: Number(strandedDraftRecovery?.recoveredCount || 0),
    setupCallRemindersSent: Number(setupCallReminders?.remindersSentCount || 0),
    ...(preMarketSelfTest ? { preMarketSelfTest } : {}),
    ...(weeklyExecutiveScorecard ? { weeklyExecutiveScorecard } : {}),
    ...(scheduledDigestCheck ? { scheduledDigestCheck } : {}),
    ...(autonomousOutreach ? { autonomousOutreach } : {}),
  };
}

const PERSONAL_FREEMAIL_DOMAINS = new Set([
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
  'cox.net',
  'charter.net',
  'earthlink.net',
]);

function extractRecipientDomainFromRow(email, explicitDomain = null) {
  const fromExplicit = String(explicitDomain || '').trim().toLowerCase();
  if (fromExplicit && fromExplicit.includes('.')) return fromExplicit;
  const clean = String(email || '').trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx <= 0) return '';
  return clean.slice(atIdx + 1).trim();
}

function appendOutreachTokenToDestination(destinationUrl, trackingToken) {
  let destPath = '/commander/demo';
  try {
    if (destinationUrl && String(destinationUrl).startsWith('/')) {
      const parsed = new URL(String(destinationUrl), SITE_ORIGIN);
      if (parsed.origin === SITE_ORIGIN) {
        if (trackingToken && !parsed.searchParams.get('outreach')) {
          parsed.searchParams.set('outreach', String(trackingToken));
        }
        destPath = `${parsed.pathname}${parsed.search}`;
      }
    } else if (destinationUrl) {
      const parsed = new URL(String(destinationUrl), SITE_ORIGIN);
      if (parsed.origin === SITE_ORIGIN) {
        if (trackingToken && !parsed.searchParams.get('outreach')) {
          parsed.searchParams.set('outreach', String(trackingToken));
        }
        destPath = `${parsed.pathname}${parsed.search}`;
      }
    } else if (trackingToken) {
      destPath = `/commander/demo?outreach=${encodeURIComponent(String(trackingToken))}`;
    }
  } catch {
    destPath = trackingToken
      ? `/commander/demo?outreach=${encodeURIComponent(String(trackingToken))}`
      : '/commander/demo';
  }
  return destPath;
}

export function buildTrackedOutreachClickUrl(trackingToken, destinationUrl) {
  const destPath = appendOutreachTokenToDestination(destinationUrl, trackingToken);
  return `${SITE_ORIGIN}/api/growth/capture?outreach=${encodeURIComponent(
    String(trackingToken || '')
  )}&dest=${encodeURIComponent(destPath)}`;
}

/**
 * Summarizes autonomous crawler, extraction, outreach send, verified human click,
 * Club JAQK demo launch, and inbound reply activity over `sinceIso` for the
 * scheduled 8 AM / 12 PM / 5 PM CT Lead Digests and 9:05 AM Playbook (#18).
 */
export async function summarizeAutonomousOutreachWindow(
  supabase,
  { sinceIso = null, referenceDate = new Date() } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const effectiveSinceIso =
    sinceIso || new Date(refDate.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const empty = {
    sinceIso: effectiveSinceIso,
    websitesCrawled: 0,
    emailsExtracted: 0,
    autoEmailsSent: 0,
    verifiedHumanClicks: 0,
    demoSessionsLaunched: 0,
    inboundReplies: 0,
    humanClicksCount: 0,
    demosExploredCount: 0,
    roiModeledCount: 0,
    ownerProposalsCount: 0,
    trialsProvisionedCount: 0,
  };
  if (!supabase || typeof supabase.from !== 'function') return empty;

  const [venuesRes, seriesRes, queueRes] = await Promise.all([
    Promise.resolve()
      .then(() =>
        supabase
          .from('poker_venues')
          .select('id, email, last_outreach_crawled_at')
          .gte('last_outreach_crawled_at', effectiveSinceIso)
          .limit(500)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('poker_series')
          .select('id, last_outreach_crawled_at')
          .gte('last_outreach_crawled_at', effectiveSinceIso)
          .limit(500)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_auto_outreach_queue')
          .select(
            'id, prospect_email, outreach_status, touch1_sent_at, touch2_sent_at, touch3_sent_at, demo_followup_sent_at, clicked_followup_sent_at, first_clicked_at, last_clicked_at, human_click_count, demo_launched_at, demo_surfaces_explored, custom_mirror_requested_at, trial_provisioned_at, replied_at, metadata, created_at, updated_at'
          )
          .gte('updated_at', effectiveSinceIso)
          .limit(500)
      )
      .then(async (res) => {
        if (!res?.error) return res;
        return supabase
          .from('growth_auto_outreach_queue')
          .select(
            'id, prospect_email, outreach_status, touch1_sent_at, touch2_sent_at, first_clicked_at, last_clicked_at, human_click_count, demo_launched_at, replied_at, metadata, created_at, updated_at'
          )
          .gte('updated_at', effectiveSinceIso)
          .limit(500);
      })
      .catch(() => ({ data: [], error: null })),
  ]);

  const venueRows = (!venuesRes?.error && Array.isArray(venuesRes?.data) ? venuesRes.data : []).filter(
    (r) => r?.last_outreach_crawled_at && String(r.last_outreach_crawled_at) >= effectiveSinceIso
  );
  const seriesRows = (
    !seriesRes?.error && Array.isArray(seriesRes?.data) ? seriesRes.data : []
  ).filter(
    (r) => r?.last_outreach_crawled_at && String(r.last_outreach_crawled_at) >= effectiveSinceIso
  );
  const queueRows = (!queueRes?.error && Array.isArray(queueRes?.data) ? queueRes.data : []).filter(
    (r) => !r?.updated_at || String(r.updated_at) >= effectiveSinceIso
  );

  let emailsExtracted = 0;
  let autoEmailsSent = 0;
  let verifiedHumanClicks = 0;
  let demoSessionsLaunched = 0;
  let inboundReplies = 0;
  let roiModeledCount = 0;
  let ownerProposalsCount = 0;
  let trialsProvisionedCount = 0;

  for (const r of queueRows) {
    if (!r || typeof r !== 'object') continue;
    const meta =
      r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata)
        ? r.metadata
        : {};
    if (r.prospect_email && (!r.created_at || String(r.created_at) >= effectiveSinceIso)) {
      emailsExtracted += 1;
    }
    const t1InWin = Boolean(r.touch1_sent_at && String(r.touch1_sent_at) >= effectiveSinceIso);
    const t2InWin = Boolean(r.touch2_sent_at && String(r.touch2_sent_at) >= effectiveSinceIso);
    const t3InWin = Boolean(r.touch3_sent_at && String(r.touch3_sent_at) >= effectiveSinceIso);
    const dfInWin = Boolean(
      r.demo_followup_sent_at && String(r.demo_followup_sent_at) >= effectiveSinceIso
    );
    const cfInWin = Boolean(
      r.clicked_followup_sent_at && String(r.clicked_followup_sent_at) >= effectiveSinceIso
    );
    if (t1InWin || t2InWin || t3InWin || dfInWin || cfInWin) {
      autoEmailsSent +=
        (t1InWin ? 1 : 0) +
        (t2InWin ? 1 : 0) +
        (t3InWin ? 1 : 0) +
        (dfInWin ? 1 : 0) +
        (cfInWin ? 1 : 0);
    } else if (
      !r.touch1_sent_at &&
      !r.touch2_sent_at &&
      (r.outreach_status === 'touch1_sent' || r.outreach_status === 'touch2_sent')
    ) {
      autoEmailsSent += 1;
    }
    if (
      Number(r.human_click_count || 0) > 0 &&
      (!r.last_clicked_at || String(r.last_clicked_at) >= effectiveSinceIso)
    ) {
      verifiedHumanClicks += 1;
    }
    if (
      (r.demo_launched_at && (!r.updated_at || String(r.demo_launched_at) >= effectiveSinceIso)) ||
      (!r.demo_launched_at &&
        Array.isArray(r.demo_surfaces_explored) &&
        r.demo_surfaces_explored.length > 0)
    ) {
      demoSessionsLaunched += 1;
    }
    if (
      (meta.roiCalculatedAt && String(meta.roiCalculatedAt) >= effectiveSinceIso) ||
      (!meta.roiCalculatedAt && Number(meta.modeledAnnualSavingsDollars || 0) > 0)
    ) {
      roiModeledCount += 1;
    }
    if (
      (meta.ownerProposalRequestedAt &&
        String(meta.ownerProposalRequestedAt) >= effectiveSinceIso) ||
      (r.custom_mirror_requested_at &&
        String(r.custom_mirror_requested_at) >= effectiveSinceIso)
    ) {
      ownerProposalsCount += 1;
    }
    if (
      (r.trial_provisioned_at && String(r.trial_provisioned_at) >= effectiveSinceIso) ||
      (!r.trial_provisioned_at && String(r.outreach_status || '').toLowerCase() === 'converted')
    ) {
      trialsProvisionedCount += 1;
    }
    if (
      (r.replied_at && String(r.replied_at) >= effectiveSinceIso) ||
      (!r.replied_at && r.outreach_status === 'replied')
    ) {
      inboundReplies += 1;
    }
  }

  return {
    sinceIso: effectiveSinceIso,
    websitesCrawled: venueRows.length + seriesRows.length,
    emailsExtracted,
    autoEmailsSent,
    verifiedHumanClicks,
    demoSessionsLaunched,
    inboundReplies,
    humanClicksCount: verifiedHumanClicks,
    demosExploredCount: demoSessionsLaunched,
    roiModeledCount,
    ownerProposalsCount,
    trialsProvisionedCount,
  };
}

function resolveOutreachSegment(row) {
  const meta =
    row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? row.metadata
      : {};
  const rawVertical = String(row?.vertical || 'poker_clubs').trim().toLowerCase();
  const vertical = resolveCommercialOrCharityVertical({
    vertical: rawVertical,
    organizationName: String(
      row?.organization_name ||
        row?.organizationName ||
        row?.prospect_name ||
        row?.prospectName ||
        ''
    ),
    text: String(meta.discoveryQuery || meta.rawText || ''),
  });
  const venueType = String(meta.venueType || meta.venue_type || '').trim().toLowerCase();
  const sourceType = String(row?.source_type || '').trim().toLowerCase();

  if (
    row?.series_id ||
    sourceType === 'poker_series_website' ||
    /\b(series|tour|circuit|festival)\b/.test(venueType)
  ) {
    return 'series';
  }
  if (
    vertical === 'charities' ||
    sourceType === 'propublica_nonprofit' ||
    /\b(charity|nonprofit|501c3|fundraiser)\b/.test(venueType)
  ) {
    return 'charity';
  }
  if (
    vertical === 'creators' ||
    sourceType === 'creator_channel' ||
    /\bcreator\b/.test(venueType)
  ) {
    return 'creators';
  }
  if (
    vertical === 'bar_leagues' ||
    vertical === 'home_games' ||
    vertical === 'college_corporate' ||
    sourceType === 'meetup_event_website'
  ) {
    return 'bar_home_campus';
  }
  if (vertical === 'casino_vendors' || /\bcasino\b/.test(venueType)) {
    return 'casino';
  }
  return 'poker_club';
}

export const CLUB_COMMANDER_DEMO_SURFACE_LABELS = Object.freeze({
  waitlist: 'Waitlist Desk',
  tables: 'Tables & Floor',
  cash: 'Tables & Floor',
  floor: 'Tables & Floor',
  tournaments: 'Live Tournament Clock',
  clock: 'Live Tournament Clock',
  'close-day': 'End-Of-Day Z-Report',
  'churn-prediction': 'AI Churn Prediction',
  leagues: 'League Standings & Seasons',
  'table-tablets': 'Dealer & Table Tablets',
  tv: 'Lobby TV Display',
  display: 'Lobby TV Display',
  ipad: 'Dealer & Table Tablets',
  dealer: 'Dealer & Table Tablets',
  cashier: 'Cashier Cage',
  cage: 'Cashier Cage',
  kiosk: 'Player Kiosk',
});

function formatExploredDemoSurfacesList(rawSurfaces) {
  return describeExploredCommanderSurfaces(rawSurfaces).slice(0, 8);
}

const US_STATE_TO_IANA_TIMEZONE = Object.freeze({
  // Eastern ('America/New_York')
  CT: 'America/New_York',
  DE: 'America/New_York',
  DC: 'America/New_York',
  FL: 'America/New_York',
  GA: 'America/New_York',
  IN: 'America/New_York',
  KY: 'America/New_York',
  ME: 'America/New_York',
  MD: 'America/New_York',
  MA: 'America/New_York',
  MI: 'America/New_York',
  NH: 'America/New_York',
  NJ: 'America/New_York',
  NY: 'America/New_York',
  NC: 'America/New_York',
  OH: 'America/New_York',
  PA: 'America/New_York',
  RI: 'America/New_York',
  SC: 'America/New_York',
  VT: 'America/New_York',
  VA: 'America/New_York',
  WV: 'America/New_York',
  // Central ('America/Chicago')
  AL: 'America/Chicago',
  AR: 'America/Chicago',
  IL: 'America/Chicago',
  IA: 'America/Chicago',
  KS: 'America/Chicago',
  LA: 'America/Chicago',
  MN: 'America/Chicago',
  MS: 'America/Chicago',
  MO: 'America/Chicago',
  NE: 'America/Chicago',
  ND: 'America/Chicago',
  OK: 'America/Chicago',
  SD: 'America/Chicago',
  TN: 'America/Chicago',
  TX: 'America/Chicago',
  WI: 'America/Chicago',
  // Mountain ('America/Denver')
  CO: 'America/Denver',
  ID: 'America/Denver',
  MT: 'America/Denver',
  NM: 'America/Denver',
  UT: 'America/Denver',
  WY: 'America/Denver',
  // Arizona ('America/Phoenix')
  AZ: 'America/Phoenix',
  // Pacific ('America/Los_Angeles')
  CA: 'America/Los_Angeles',
  NV: 'America/Los_Angeles',
  OR: 'America/Los_Angeles',
  WA: 'America/Los_Angeles',
  // Alaska ('America/Anchorage')
  AK: 'America/Anchorage',
  // Hawaii ('Pacific/Honolulu')
  HI: 'Pacific/Honolulu',
});

const TZ_ABBREV_TO_IANA = Object.freeze({
  ET: 'America/New_York',
  EST: 'America/New_York',
  EDT: 'America/New_York',
  CT: 'America/Chicago',
  CST: 'America/Chicago',
  CDT: 'America/Chicago',
  MT: 'America/Denver',
  MST: 'America/Denver',
  MDT: 'America/Denver',
  PT: 'America/Los_Angeles',
  PST: 'America/Los_Angeles',
  PDT: 'America/Los_Angeles',
  AKT: 'America/Anchorage',
  AKST: 'America/Anchorage',
  AKDT: 'America/Anchorage',
  HST: 'Pacific/Honolulu',
});

/**
 * Maps all 50 US states + DC (or an existing IANA timezone identifier) to its
 * canonical IANA timezone, defaulting safely to `'America/Chicago'`.
 */
export function resolveProspectIanaTimezone(stateOrTz) {
  const raw = String(stateOrTz ?? '').trim();
  if (!raw) return CHICAGO_TIMEZONE;
  if (raw.includes('/')) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: raw }).format(new Date(0));
      return raw;
    } catch {
      return CHICAGO_TIMEZONE;
    }
  }
  const upper = raw.toUpperCase();
  if (TZ_ABBREV_TO_IANA[upper]) return TZ_ABBREV_TO_IANA[upper];
  if (US_STATE_TO_IANA_TIMEZONE[upper]) return US_STATE_TO_IANA_TIMEZONE[upper];
  const normState = normalizeUsStateCode(raw);
  if (normState && US_STATE_TO_IANA_TIMEZONE[normState]) {
    return US_STATE_TO_IANA_TIMEZONE[normState];
  }
  return CHICAGO_TIMEZONE;
}

export function getProspectLocalHour(stateOrTz, nowDate = new Date()) {
  const timeZone = resolveProspectIanaTimezone(stateOrTz);
  const d = nowDate instanceof Date ? nowDate : new Date(nowDate);
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(d);
    const parsed = Number(formatted);
    if (Number.isFinite(parsed)) return ((parsed % 24) + 24) % 24;
  } catch {
    /* fallback to Chicago */
  }
  return getChicagoCalendarParts(d).hour;
}

export function isWithinProspectLocalOutreachWindow(
  queueRow,
  nowDate = new Date(),
  { bypassWindow = false } = {}
) {
  const rawTzOrState =
    typeof queueRow === 'string'
      ? queueRow
      : queueRow?.prospect_timezone ||
        queueRow?.prospectTimezone ||
        queueRow?.state ||
        queueRow?.metadata?.state ||
        null;
  const timezone = resolveProspectIanaTimezone(rawTzOrState);
  const localHour = getProspectLocalHour(timezone, nowDate);
  if (bypassWindow === true) {
    return { allowed: true, isPrimeMorning: true, timezone, localHour };
  }
  const allowed = localHour >= 9 && localHour < 20;
  const isPrimeMorning = localHour >= 9 && localHour < 12;
  return { allowed, isPrimeMorning, timezone, localHour };
}

const SYNTHETIC_TOURNAMENT_LABEL_RE =
  /\b(?:test|qa|e2e|dummy|placeholder|sample\s+test|tbd)\b/i;

function formatGuaranteedCompact(rawGtd) {
  const g = Number(rawGtd);
  if (!Number.isFinite(g) || g < 500) return '';
  if (g >= 1000 && g % 1000 === 0) return `$${g / 1000}K GTD`;
  if (g >= 1000 && g % 100 === 0) return `$${(g / 1000).toFixed(1)}K GTD`;
  return `$${Math.round(g).toLocaleString('en-US')} GTD`;
}

function buildFeaturedTournamentLabel(tournaments) {
  const valid = (Array.isArray(tournaments) ? tournaments : []).filter((t) => {
    if (!t || t.is_active === false || t.is_suppressed === true) return false;
    const name = String(t.tournament_name || '').trim();
    if (name && SYNTHETIC_TOURNAMENT_LABEL_RE.test(name)) return false;
    return Boolean(name || Number(t.buy_in) > 0 || Number(t.guaranteed) > 0);
  });
  if (valid.length === 0) return null;

  const ranked = [...valid].sort((a, b) => {
    const gDiff = Number(b.guaranteed || 0) - Number(a.guaranteed || 0);
    if (gDiff !== 0) return gDiff;
    const bDiff = Number(b.buy_in || 0) - Number(a.buy_in || 0);
    if (bDiff !== 0) return bDiff;
    return String(b.tournament_name || '').length - String(a.tournament_name || '').length;
  });

  const best = ranked[0];
  const rawName = sanitizeDashes(String(best.tournament_name || '').trim());
  const rawDay = sanitizeDashes(String(best.day_of_week || '').trim());
  const buyInNum = Number(best.buy_in);
  const buyInPrefix =
    Number.isFinite(buyInNum) && buyInNum > 0 && !rawName.includes(`$${Math.round(buyInNum)}`)
      ? `$${Math.round(buyInNum)}`
      : '';
  const gtdSuffix =
    !/\b(?:gtd|guaranteed)\b/i.test(rawName) ? formatGuaranteedCompact(best.guaranteed) : '';

  const isGenericName = !rawName || /^(?:nlh|no[- ]?limit|hold'?em|tournament|poker)$/i.test(rawName);
  const dayPart =
    rawDay &&
    !/^daily$/i.test(rawDay) &&
    (!rawName || !rawName.toLowerCase().includes(rawDay.toLowerCase())) &&
    (isGenericName || Boolean(gtdSuffix))
      ? rawDay
      : '';
  const coreName = isGenericName ? (dayPart ? '' : rawName || 'Deepstack') : rawName;

  const assembled = [buyInPrefix, dayPart, coreName, gtdSuffix]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  return assembled || null;
}

function buildCashStakesLabel(stakesCash, gamesOffered) {
  const rawStakes = Array.isArray(stakesCash)
    ? stakesCash
    : typeof stakesCash === 'string' && stakesCash.trim()
      ? stakesCash.split(/[,;|]+/)
      : [];
  const stakes = [];
  for (const item of rawStakes) {
    const clean = sanitizeDashes(String(item || '').trim());
    if (clean && !stakes.includes(clean)) stakes.push(clean);
    if (stakes.length >= 3) break;
  }
  if (stakes.length === 0) return null;

  const joined =
    stakes.length === 1
      ? stakes[0]
      : stakes.length === 2
        ? `${stakes[0]} & ${stakes[1]}`
        : `${stakes[0]}, ${stakes[1]} & ${stakes[2]}`;

  if (/\b(?:nlh|nlhe|hold'?em|plo|omaha|limit|mixed|stud)\b/i.test(joined)) {
    return joined.slice(0, 80);
  }

  const rawGames = Array.isArray(gamesOffered)
    ? gamesOffered
    : typeof gamesOffered === 'string' && gamesOffered.trim()
      ? gamesOffered.split(/[,;|/]+/)
      : [];
  const gamesText = rawGames.map((g) => String(g || '').trim()).join(' ');
  const hasNlh = !gamesText || /\b(?:nlh|nlhe|no[- ]?limit|hold'?em|texas)\b/i.test(gamesText);
  const hasPlo = /\b(?:plo|omaha)\b/i.test(gamesText);
  const gameSuffix = hasNlh && hasPlo ? 'NLH & PLO' : hasPlo ? 'PLO' : 'NLH';
  return `${joined} ${gameSuffix}`.trim().slice(0, 80);
}

/**
 * Batch-loads signature tournament & live cash-stakes personalization (#8)
 * across `public.venue_daily_tournaments` and `public.poker_venues` for up to
 * 50 `venueIds`. Fail-soft if tables are unpopulated in lightweight mocks.
 */
export async function loadVenueTournamentAndStakesPersonalization(adm, venueIds) {
  const map = new Map();
  const baseGet = map.get.bind(map);
  map.get = (key) => {
    const num = Number(key);
    if (Number.isInteger(num) && baseGet(num) !== undefined) return baseGet(num);
    return baseGet(key) ?? baseGet(String(key));
  };

  const cleanIds = [
    ...new Set(
      (Array.isArray(venueIds) ? venueIds : [])
        .map((id) => Number(id))
        .filter((n) => Number.isInteger(n) && n > 0)
    ),
  ].slice(0, 50);

  if (!adm || typeof adm.from !== 'function' || cleanIds.length === 0) {
    return map;
  }

  const [tournamentsRes, venuesRes] = await Promise.all([
    Promise.resolve()
      .then(() => {
        let q = adm
          .from('venue_daily_tournaments')
          .select(
            'venue_id, tournament_name, buy_in, guaranteed, day_of_week, is_active, is_suppressed'
          )
          // in-list: bounded max 50 venueIds for outreach tournament personalization
          .in('venue_id', cleanIds.slice(0, 50));
        if (typeof q?.eq === 'function') {
          q = q.eq('is_active', true).eq('is_suppressed', false);
        }
        return typeof q?.limit === 'function' ? q.limit(500) : q;
      })
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() => {
        const q = adm
          .from('poker_venues')
          .select('id, stakes_cash, games_offered, poker_tables')
          // in-list: bounded max 50 venueIds for outreach cash-stakes personalization
          .in('id', cleanIds.slice(0, 50));
        return typeof q?.limit === 'function' ? q.limit(50) : q;
      })
      .catch(() => ({ data: [], error: null })),
  ]);

  const tourneysByVenue = new Map();
  for (const t of !tournamentsRes?.error && Array.isArray(tournamentsRes?.data)
    ? tournamentsRes.data
    : []) {
    const vid = Number(t?.venue_id);
    if (!Number.isInteger(vid) || vid <= 0) continue;
    if (t.is_active === false || t.is_suppressed === true) continue;
    if (!tourneysByVenue.has(vid)) tourneysByVenue.set(vid, []);
    tourneysByVenue.get(vid).push(t);
  }

  const venueById = new Map();
  for (const v of !venuesRes?.error && Array.isArray(venuesRes?.data) ? venuesRes.data : []) {
    const vid = Number(v?.id);
    if (Number.isInteger(vid) && vid > 0) venueById.set(vid, v);
  }

  for (const vid of cleanIds) {
    const vRow = venueById.get(vid) || null;
    const tRows = tourneysByVenue.get(vid) || [];
    const featuredTournamentLabel = buildFeaturedTournamentLabel(tRows);
    const cashStakesLabel = vRow
      ? buildCashStakesLabel(vRow.stakes_cash, vRow.games_offered)
      : null;
    const tablesNum = Number(vRow?.poker_tables);
    const pokerTables = Number.isFinite(tablesNum) && tablesNum > 0 ? Math.round(tablesNum) : null;
    if (featuredTournamentLabel || cashStakesLabel || pokerTables) {
      const entry = {
        venueId: vid,
        featuredTournamentLabel,
        cashStakesLabel,
        pokerTables,
      };
      map.set(vid, entry);
      map[vid] = entry;
    }
  }

  return map;
}

/**
 * Queries non-synthetic local player demand across `growth_captured_leads`
 * (`vertical IN ('online_players','home_games','bar_leagues')`),
 * `growth_venue_demand`, and `commander_home_local_requests` (#13).
 * Fail-soft if any table is absent in lightweight unit mocks.
 */
export async function loadMetroPlayerDemandCounts(adm, statesAndCities = []) {
  const byCityState = {};
  const byState = {};
  const demandMap = new Map();
  const baseGet = demandMap.get.bind(demandMap);

  const normalizeLocPair = (rawCity, rawState) => {
    const cleanCity = typeof rawCity === 'string' ? rawCity.trim().toLowerCase() : '';
    const cleanState =
      normalizeUsStateCode(rawState) ||
      (typeof rawState === 'string' && /^[A-Za-z]{2}$/.test(rawState.trim())
        ? rawState.trim().toUpperCase()
        : '');
    return { cleanCity, cleanState };
  };

  const resolveCount = (rawCity, rawState) => {
    const { cleanCity, cleanState } = normalizeLocPair(rawCity, rawState);
    if (cleanCity && cleanState) {
      const cityCount = Number(byCityState[`${cleanCity}|${cleanState.toLowerCase()}`] || 0);
      const stateCount = Number(byState[cleanState] || 0);
      if (cityCount >= 3) return cityCount;
      if (stateCount >= 3) return stateCount;
      return cityCount || stateCount || 0;
    }
    if (cleanState) return Number(byState[cleanState] || 0);
    if (cleanCity) {
      let sum = 0;
      for (const [k, v] of Object.entries(byCityState)) {
        if (k.startsWith(`${cleanCity}|`)) sum += Number(v || 0);
      }
      return sum;
    }
    return 0;
  };

  demandMap.byCityState = byCityState;
  demandMap.byState = byState;
  demandMap.resolveCount = resolveCount;
  demandMap.get = (keyOrObj) => {
    if (keyOrObj && typeof keyOrObj === 'object') {
      return resolveCount(keyOrObj.city, keyOrObj.state);
    }
    const rawKey = String(keyOrObj ?? '').trim();
    if (!rawKey) return 0;
    if (baseGet(rawKey) !== undefined) return baseGet(rawKey);
    if (baseGet(rawKey.toLowerCase()) !== undefined) return baseGet(rawKey.toLowerCase());
    if (baseGet(rawKey.toUpperCase()) !== undefined) return baseGet(rawKey.toUpperCase());
    if (rawKey.includes(',')) {
      const [cPart, sPart] = rawKey.split(',');
      return resolveCount(cPart, sPart);
    }
    if (rawKey.includes('|')) {
      const [cPart, sPart] = rawKey.split('|');
      return resolveCount(cPart, sPart);
    }
    const asState = normalizeUsStateCode(rawKey);
    if (asState) return Number(byState[asState] || 0);
    return resolveCount(rawKey, '');
  };

  if (!adm || typeof adm.from !== 'function') {
    return demandMap;
  }

  const stateSet = new Set();
  const rawItems = Array.isArray(statesAndCities)
    ? statesAndCities
    : statesAndCities && typeof statesAndCities === 'object'
      ? [
          ...(Array.isArray(statesAndCities.states) ? statesAndCities.states : []),
          ...(Array.isArray(statesAndCities.pairs) ? statesAndCities.pairs : []),
          statesAndCities,
        ]
      : [];
  for (const item of rawItems) {
    if (!item) continue;
    if (typeof item === 'string') {
      const parts = item.includes(',') ? item.split(',') : item.includes('|') ? item.split('|') : [item];
      const st = normalizeUsStateCode(parts[parts.length - 1]);
      if (st) stateSet.add(st);
    } else if (typeof item === 'object') {
      const st = normalizeUsStateCode(item.state);
      if (st) stateSet.add(st);
    }
  }
  const targetStates = [...stateSet].slice(0, 50);

  const [capturedRes, venueDemandRes, homeRequestsRes] = await Promise.all([
    Promise.resolve()
      .then(() => {
        let q = adm
          .from('growth_captured_leads')
          .select(
            'id, vertical, city, state, email, display_name, organization_name, converted_user_id, triage_status, tool_config'
          )
          // in-list: bounded 3 active player-demand verticals
          .in('vertical', ['online_players', 'home_games', 'bar_leagues']);
        if (targetStates.length > 0 && typeof q?.in === 'function') {
          // in-list: bounded max 50 US state codes for player demand count
          q = q.in('state', targetStates.slice(0, 50));
        }
        return typeof q?.limit === 'function' ? q.limit(500) : q;
      })
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() => {
        let q = adm
          .from('growth_venue_demand')
          .select('id, venue_key, venue_name, city, state, player_request_count');
        if (targetStates.length > 0 && typeof q?.in === 'function') {
          // in-list: bounded max 50 US state codes for venue demand count
          q = q.in('state', targetStates.slice(0, 50));
        }
        return typeof q?.limit === 'function' ? q.limit(500) : q;
      })
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() => {
        let q = adm
          .from('commander_home_local_requests')
          .select('id, user_id, city, state, status');
        if (targetStates.length > 0 && typeof q?.in === 'function') {
          // in-list: bounded max 50 US state codes for home game local requests
          q = q.in('state', targetStates.slice(0, 50));
        }
        return typeof q?.limit === 'function' ? q.limit(500) : q;
      })
      .catch(() => ({ data: [], error: null })),
  ]);

  const addDemand = (rawCity, rawState, delta) => {
    const count = Math.max(0, Math.round(Number(delta) || 0));
    if (count <= 0) return;
    const { cleanCity, cleanState } = normalizeLocPair(rawCity, rawState);
    if (cleanState) {
      byState[cleanState] = (byState[cleanState] || 0) + count;
    }
    if (cleanCity && cleanState) {
      const key = `${cleanCity}|${cleanState.toLowerCase()}`;
      byCityState[key] = (byCityState[key] || 0) + count;
    }
  };

  for (const r of !capturedRes?.error && Array.isArray(capturedRes?.data) ? capturedRes.data : []) {
    if (!r || typeof r !== 'object') continue;
    if (!['online_players', 'home_games', 'bar_leagues'].includes(String(r.vertical || ''))) {
      continue;
    }
    if (isScrapedColdLead(r) || r?.tool_config?.isSyntheticProbe === true) continue;
    if (String(r.triage_status || '').toLowerCase() === 'suppressed') continue;
    if (isSyntheticGrowthRecord(r)) continue;
    if (
      isSyntheticOrInternalLeadContact({
        email: r.email,
        displayName: r.display_name,
        organizationName: r.organization_name,
        userId: r.converted_user_id,
        ownerUserId: OWNER_USER_ID,
      })
    ) {
      continue;
    }
    addDemand(r.city, r.state, 1);
  }

  for (const r of !venueDemandRes?.error && Array.isArray(venueDemandRes?.data)
    ? venueDemandRes.data
    : []) {
    if (!r || typeof r !== 'object' || isSyntheticGrowthRecord(r)) continue;
    addDemand(r.city, r.state, Math.max(0, Number(r.player_request_count ?? 1)));
  }

  const seenHomeRequesters = new Set();
  for (const r of !homeRequestsRes?.error && Array.isArray(homeRequestsRes?.data)
    ? homeRequestsRes.data
    : []) {
    if (!r || typeof r !== 'object' || isSyntheticGrowthRecord(r)) continue;
    const status = String(r.status || 'open').trim().toLowerCase();
    if (['closed', 'cancelled', 'canceled', 'suppressed'].includes(status)) continue;
    const { cleanCity, cleanState } = normalizeLocPair(r.city, r.state);
    if (r.user_id) {
      const dedupeReqKey = `${String(r.user_id)}|${cleanCity}|${cleanState}`;
      if (seenHomeRequesters.has(dedupeReqKey)) continue;
      seenHomeRequesters.add(dedupeReqKey);
    }
    addDemand(r.city, r.state, 1);
  }

  for (const [st, cnt] of Object.entries(byState)) {
    demandMap.set(st, cnt);
    demandMap[st] = cnt;
  }
  for (const [csKey, cnt] of Object.entries(byCityState)) {
    demandMap.set(csKey, cnt);
    demandMap[csKey] = cnt;
  }

  return demandMap;
}

const INBOUND_UNSUBSCRIBE_NEGATION_RE =
  /\b(?:please\s+)?(?:do\s+not|don'?t)\s+(?:unsubscribe|remove|take\s+(?:me|us)\s+off)\b/i;
const INBOUND_UNSUBSCRIBE_INTENT_RE =
  /\b(unsubscribe|remove\s+(?:me|us)|stop\s+emailing|take\s+(?:me|us)\s+off|opt\s*[-]?out|do\s+not\s+contact|please\s+remove|stop\s+sending|never\s+email)\b/i;
const INBOUND_AUTO_REPLY_INTENT_RE =
  /\b(out\s+of\s+(?:the\s+)?office|automatic\s+reply|auto[- ]?reply|vacation\s+response)\b/i;
const INBOUND_REFERRAL_CUE_RE =
  /\b(reach\s+out(?:\s+to)?|contact|email|e-mail|talk\s+to|speak\s+(?:to|with)|ask|handles|manager|director|gm\b|coordinator|owner|president|instead|forward(?:ed|ing)?|wrong\s+(?:person|department|inbox)|cc(?:'d|ed|ing)?\b)/i;
const INBOUND_PRICING_INTENT_RE =
  /\b(prices?|pricing|costs?|how\s+much|monthly|fees?|subscriptions?|rates?|quotes?)\b/i;
const INBOUND_WALKTHROUGH_INTENT_RE =
  /\b(calls?|zoom|demos?|walkthroughs?|schedules?|scheduling|phones?|monday|tuesday|wednesday|thursday|friday|tomorrow|meet(?:ing)?)\b/i;
const INBOUND_MIGRATION_INTENT_RE =
  /\b(bravo|pokeratlas|poker\s+atlas|switch(?:ing)?|import(?:ing)?|migrat(?:e|ing|ion))\b/i;
const INBOUND_CHARITY_GALA_INTENT_RE =
  /\b(galas?|fundraisers?|fundraising|501\s*\(?\s*c\s*\)?\s*\(?\s*3\s*\)?|501c3|sponsors?|charit(?:y|ies)|nonprofits?|non-profits?)\b/i;
const INBOUND_EMAIL_EXTRACT_RE = /\b([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{2,120}\.[a-zA-Z]{2,12})\b/g;

function stripQuotedReplyFooter(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  const kept = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^>/.test(trimmed)) continue;
    if (/^-{3,}\s*original\s+message\s*-{3,}/i.test(trimmed)) break;
    if (/^on\s+.+\bwrote:\s*$/i.test(trimmed)) break;
    if (/^sent\s+to\s+public\s+organizer\s+contact\b/i.test(trimmed)) continue;
    kept.push(line);
  }
  return kept.join('\n').trim();
}

/**
 * Extracts a referred decision-maker's email address from an inbound reply body
 * when accompanied by referral cues (`reach out to`, `contact`, `manager`, `instead`, `cc`, etc.),
 * strictly excluding `smarter.poker` addresses and the replying `senderEmail` (#12).
 */
export function extractReferredDecisionMakerEmail(text, { senderEmail = '' } = {}) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const cleanSender = String(senderEmail || '').trim().toLowerCase();
  const unquoted = stripQuotedReplyFooter(raw);
  const scopes = [unquoted, raw].filter(Boolean);

  for (const scope of scopes) {
    if (!INBOUND_REFERRAL_CUE_RE.test(scope)) continue;
    INBOUND_EMAIL_EXTRACT_RE.lastIndex = 0;
    let match;
    while ((match = INBOUND_EMAIL_EXTRACT_RE.exec(scope)) !== null) {
      const cand = String(match[1] || '')
        .trim()
        .replace(/[.,;:!?)]+$/, '')
        .toLowerCase();
      if (!cand || cand.length > 254) continue;
      if (cand === cleanSender) continue;
      const domain = cand.split('@')[1] || '';
      if (!domain || !domain.includes('.')) continue;
      if (
        domain === 'smarter.poker' ||
        domain.endsWith('.smarter.poker') ||
        domain === 'bekavactrading.com' ||
        domain === 'clubjaqk.com' ||
        domain === 'example.com' ||
        domain === 'website.com' ||
        domain === 'domain.com'
      ) {
        continue;
      }
      if (isSyntheticDeliverabilityProbeEmail(cand)) continue;
      return cand;
    }
  }
  return null;
}

/**
 * Classifies an inbound reply into `'unsubscribe'`, `'auto_reply'`, `'referral'`,
 * `'pricing'`, `'walkthrough'`, `'migration'`, `'charity_gala'`, or `'general_interest'` (#12, #17a).
 */
export function classifyInboundGrowthReplyIntent(
  text = '',
  subject = '',
  { senderEmail = '' } = {}
) {
  const argA = String(text || '').trim();
  const argB = String(subject || '').trim();
  const combined = `${argA}\n${argB}`.trim();
  if (!combined) return 'general_interest';

  if (
    INBOUND_UNSUBSCRIBE_INTENT_RE.test(combined) &&
    !INBOUND_UNSUBSCRIBE_NEGATION_RE.test(combined)
  ) {
    return 'unsubscribe';
  }
  if (INBOUND_AUTO_REPLY_INTENT_RE.test(combined)) {
    return 'auto_reply';
  }

  // Handle callers passing either (text, subject) or legacy (subject, text) where subject starts with Re:/Fwd:
  const argALooksLikeReplySubject = /^(?:re|fwd?)\s*:/i.test(argA) && Boolean(argB);
  const primaryBody = argALooksLikeReplySubject ? argB : argA || argB;

  if (
    extractReferredDecisionMakerEmail(primaryBody, { senderEmail }) ||
    extractReferredDecisionMakerEmail(combined, { senderEmail })
  ) {
    return 'referral';
  }

  for (const candidateScope of [primaryBody, combined]) {
    if (!candidateScope) continue;
    if (INBOUND_PRICING_INTENT_RE.test(candidateScope)) return 'pricing';
    if (INBOUND_MIGRATION_INTENT_RE.test(candidateScope)) return 'migration';
    if (INBOUND_CHARITY_GALA_INTENT_RE.test(candidateScope)) return 'charity_gala';
    if (INBOUND_WALKTHROUGH_INTENT_RE.test(candidateScope)) return 'walkthrough';
  }

  return 'general_interest';
}

/**
 * Pre-drafts a concise personal founder "Smart Reply" matched to the prospect's
 * inbound reply intent (#17a).
 */
export function buildSmartReplyDraftForIntent({
  intent = 'general_interest',
  organizationName = '',
  senderName = '',
  referredEmail = '',
} = {}) {
  if (intent === 'unsubscribe' || intent === 'auto_reply') return '';
  const org = sanitizeDashes(
    String(organizationName || '').trim() || 'your poker room'
  );
  const rawSender = sanitizeDashes(String(senderName || '').trim());
  const cleanFirst =
    rawSender &&
    !rawSender.includes('@') &&
    rawSender.toLowerCase() !== org.toLowerCase()
      ? rawSender.split(/\s+/)[0]
      : '';
  const greeting = cleanFirst ? `Hi ${cleanFirst},` : 'Hi there,';
  const cleanReferred = sanitizeDashes(String(referredEmail || '').trim());

  if (intent === 'referral') {
    return [
      `${greeting} appreciate you pointing me in the right direction! I will reach out to ${cleanReferred || 'your poker room manager'} directly with the live Club JAQK floor sample for ${org} so I do not clutter your inbox.`,
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
    ].join('\n');
  }

  if (intent === 'pricing') {
    return [
      `${greeting} thanks for asking! Smarter.Poker directory schedules, player waitlist alerts, and our Smart TV tournament blind clock are completely free, and full Club Commander floor software (waitlist desk, Lobby TV, table iPads, and cashier cage) is flat-rate monthly with zero per-table or per-player fees for ${org}.`,
      '',
      'Happy to send the exact breakdown or hop on a quick 10-minute call whenever works best for you.',
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
    ].join('\n');
  }

  if (intent === 'walkthrough') {
    return [
      `${greeting} would love to walk you through ${org}'s live floor setup! Let me know what day/time window works best (and whether you prefer Zoom or a quick phone call), and I will have a custom ${org} mirror room pre-loaded before we connect.`,
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
    ].join('\n');
  }

  if (intent === 'migration') {
    return [
      `${greeting} migrating ${org} from Bravo or PokerAtlas is painless - our team imports your daily tournament structures, cash game stakes, and floor layout directly so there is zero downtime for your dealers or desk staff.`,
      '',
      'Reply with your current schedule link or PDF anytime and I will stage a live mirror room for you to test first.',
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
    ].join('\n');
  }

  if (intent === 'charity_gala') {
    return [
      `${greeting} excited to support ${org}'s fundraiser! Our Charity Poker Night-In-A-Box kit (3.5-hour Smart TV blind clock, live fundraising thermometer, printable QR seat-draw cards, and 501(c)(3) table-sponsor pledge page) is 100% free for charity events.`,
      '',
      'Reply with your gala date and expected player count and I will configure your event page personally.',
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
    ].join('\n');
  }

  return [
    `${greeting} thanks so much for getting back to me! I would be glad to pre-load ${org}'s cash stakes and tournament blind structures into a custom Smarter.Poker mirror floor so your team can click through everything hands-on.`,
    '',
    'Feel free to reply with your schedule or share a good 10-minute window to connect.',
    '',
    'Best,',
    'Dan',
    'Founder, Smarter.Poker',
  ].join('\n');
}

function buildJaqkMirrorDestinationUrl(row, org, pokerTables) {
  const existingPrebuilt = String(row?.prebuilt_asset_url || row?.prebuiltAssetUrl || '').trim();
  if (existingPrebuilt) {
    try {
      const u = new URL(existingPrebuilt, SITE_ORIGIN);
      if (u.origin === SITE_ORIGIN && u.pathname.startsWith('/start/poker-club')) {
        if (!u.searchParams.get('demo')) u.searchParams.set('demo', 'jaqk');
        if (org && org !== 'Your Poker Room' && !u.searchParams.get('org')) {
          u.searchParams.set('org', org.slice(0, 80));
        }
        return u.href;
      }
    } catch {
      /* build fresh mirror URL below */
    }
  }
  const params = new URLSearchParams({ demo: 'jaqk' });
  if (org && org !== 'Your Poker Room') params.set('org', org.slice(0, 80));
  if (row?.city) params.set('city', String(row.city).trim().slice(0, 50));
  if (row?.state) params.set('state', String(row.state).trim().slice(0, 16));
  if (Number(pokerTables) > 0) params.set('tables', String(Math.round(Number(pokerTables))));
  return `${SITE_ORIGIN}/start/poker-club?${params.toString()}`;
}

const DISQUALIFIED_NON_PROSPECT_EXACT_DOMAINS = new Set([
  'houston.com',
  'san.com',
  'sanmar.com',
  'timeout.com',
  'wsop.com',
  'wpt.com',
  'cardgames.io',
  'solitaired.com',
  '247freepoker.com',
  'arkadium.com',
  'poki.com',
  'crazygames.com',
  'miniclip.com',
  'pogo.com',
]);

function normalizeCandidateProspectDomain(rawInput) {
  const raw = String(rawInput || '').trim().toLowerCase();
  if (!raw) return '';
  let host = raw;
  if (raw.includes('@') && !raw.includes('://')) {
    host = raw.slice(raw.lastIndexOf('@') + 1);
  } else if (raw.includes('://')) {
    try {
      host = new URL(raw).hostname.toLowerCase();
    } catch {
      host = '';
    }
  } else if (raw.includes('/')) {
    try {
      host = new URL(`https://${raw}`).hostname.toLowerCase();
    } catch {
      host = raw.split('/')[0];
    }
  }
  return host.replace(/\.+$/, '').replace(/^www\./, '').trim();
}

function isDisqualifiedDomainToken(domain) {
  if (!domain || !domain.includes('.')) return false;
  if (
    domain.endsWith('.gov') ||
    domain.endsWith('.mil') ||
    /\.gov\.[a-z]{2,}$/.test(domain) ||
    /\.mil\.[a-z]{2,}$/.test(domain)
  ) {
    return true;
  }
  for (const exact of DISQUALIFIED_NON_PROSPECT_EXACT_DOMAINS) {
    if (domain === exact || domain.endsWith(`.${exact}`)) return true;
  }
  const labels = domain.split('.');
  const tld = labels[labels.length - 1];
  const registrableSecondLevel = labels.length >= 2 ? labels[labels.length - 2] : '';
  if ((tld === 'com' || tld === 'org') && registrableSecondLevel.startsWith('visit')) {
    return true;
  }
  if (
    /(?:^|\.)(?:pokerstars|ggpoker|betmgm|partypoker|888poker)[a-z0-9-]*\./.test(domain) ||
    /^(?:pokerstars|ggpoker|betmgm|partypoker|888poker)[a-z0-9-]*\./.test(domain)
  ) {
    return true;
  }
  return false;
}

export function isDisqualifiedProspectBeforeSend(row) {
  if (!row || typeof row !== 'object') return false;
  const emailDom = normalizeCandidateProspectDomain(row.prospect_email || row.prospectEmail);
  const recipDom = normalizeCandidateProspectDomain(row.recipient_domain || row.recipientDomain);
  const siteDom = normalizeCandidateProspectDomain(row.website_url || row.websiteUrl);
  const candidates = [emailDom, recipDom, siteDom].filter(Boolean);
  for (const dom of candidates) {
    if (isDisqualifiedDomainToken(dom)) return true;
  }
  const dynamicCheck = pokerLeadEngine?.isDisqualifiedOutreachDomainOrOrg;
  if (typeof dynamicCheck === 'function') {
    const orgName = String(row.organization_name || row.organizationName || row.prospect_name || '').trim();
    try {
      for (const dom of candidates) {
        if (dynamicCheck(dom, orgName)) return true;
      }
      if (row.website_url && dynamicCheck(row.website_url, orgName)) return true;
      if (
        dynamicCheck({
          email: row.prospect_email || '',
          domain: emailDom || recipDom || siteDom,
          websiteUrl: row.website_url || '',
          organizationName: orgName,
        })
      ) {
        return true;
      }
    } catch {
      /* dynamic helper optional guard */
    }
  }
  return false;
}

export function evaluateOutreachDeliverabilityCircuitBreaker(
  recentRows = [],
  baseDailyCap = 90,
  options = {}
) {
  const safeBaseCap = Math.max(0, Math.floor(Number(baseDailyCap) || 90));
  const EXCLUDED_NON_SENT_STATUSES = new Set(['skipped', 'failed', 'queued', 'sending']);
  const SENT_STATUSES = new Set([
    'touch1_sent',
    'touch2_sent',
    'touch3_sent',
    'clicked',
    'replied',
    'claimed',
    'converted',
    'bounced',
    'unsubscribed',
  ]);
  const sentList = (Array.isArray(recentRows) ? recentRows : []).filter((r) => {
    if (!r || typeof r !== 'object') return false;
    const st = String(r.outreach_status || '').trim().toLowerCase();
    const isBounced = r.bounced === true || st === 'bounced';
    if (!isBounced && EXCLUDED_NON_SENT_STATUSES.has(st)) return false;
    if (isBounced || r.touch1_sent_at != null) return true;
    if (r.touch1_sent_at === undefined) {
      return SENT_STATUSES.has(st);
    }
    return false;
  });

  const refDate =
    options?.referenceDate instanceof Date
      ? options.referenceDate
      : options?.referenceDate
        ? new Date(options.referenceDate)
        : new Date();
  const refMs = Number.isFinite(refDate.getTime()) ? refDate.getTime() : Date.now();
  const cutoff24hMs = refMs - 24 * 60 * 60 * 1000;

  const sent7d = sentList.length;
  const bouncedRows = sentList.filter(
    (r) => r.bounced === true || String(r.outreach_status || '').trim().toLowerCase() === 'bounced'
  );
  const bounced7d = bouncedRows.length;
  const bounces24h = bouncedRows.filter((r) => {
    const rawTs =
      r.metadata?.bounced_at ||
      r.metadata?.bouncedAt ||
      r.bounced_at ||
      r.updated_at ||
      r.touch1_sent_at ||
      null;
    if (!rawTs) return true;
    const ms = Date.parse(String(rawTs));
    if (!Number.isFinite(ms)) return true;
    return ms >= cutoff24hMs;
  }).length;

  const rawRate = sent7d > 0 ? bounced7d / sent7d : 0;
  const bounceRate = sent7d > 0 ? Number(rawRate.toFixed(4)) : 0;

  if (sent7d >= 20 && rawRate >= 0.05) {
    return {
      state: 'paused_high_bounce',
      effectiveDailyCap: 0,
      sent7d,
      bounced7d,
      bounces24h,
      bounceRate,
    };
  }

  if (sent7d >= 20 && rawRate >= 0.03) {
    return {
      state: 'throttled',
      effectiveDailyCap: Math.max(10, Math.floor(safeBaseCap / 2)),
      sent7d,
      bounced7d,
      bounces24h,
      bounceRate,
    };
  }

  return {
    state: 'healthy',
    effectiveDailyCap: safeBaseCap,
    sent7d,
    bounced7d,
    bounces24h,
    bounceRate,
  };
}

export const OUTREACH_TRIAL_DAILY_CAP = 10;
const OUTREACH_TRIAL_AFTER_MS = 12 * 60 * 60 * 1000;

/**
 * How many a day while the bounce guard is closed. A guard that stops everything
 * can never see a good email, so on 2026-12-31 one bounce in 20 would have held
 * all outreach for seven days. Twelve hours after the last address that bounced,
 * a small trial goes out. Another bounce closes it again.
 */
export function outreachTrialCap(recentRows = [], nowMs = Date.now()) {
  const last = Math.max(
    0,
    ...(Array.isArray(recentRows) ? recentRows : [])
      .filter((r) => String(r?.outreach_status || '').toLowerCase() === 'bounced' || /bounce/i.test(String(r?.last_error || '')))
      .map((r) => Date.parse(r.touch1_sent_at) || nowMs)
  );
  return nowMs - last >= OUTREACH_TRIAL_AFTER_MS ? OUTREACH_TRIAL_DAILY_CAP : 0;
}

/** A sending domain earns its volume: at most double the day before, never under the trial size. */
export function outreachRampCap(recentRows = [], nowMs = Date.now()) {
  const dayBefore = (Array.isArray(recentRows) ? recentRows : []).filter((r) => {
    const age = nowMs - Date.parse(r?.touch1_sent_at);
    return age >= 24 * 60 * 60 * 1000 && age < 48 * 60 * 60 * 1000;
  }).length;
  return Math.max(OUTREACH_TRIAL_DAILY_CAP, dayBefore * 2);
}

const outreachBaseCap = () => Math.max(10, Number(process.env.GROWTH_AUTO_OUTREACH_DAILY_CAP || 90));

/** How many business emails may leave today, and why when it is none. Every sender asks here. */
export function outreachAllowance(rows = [], nowMs = Date.now(), base = outreachBaseCap()) {
  const deliverabilityCircuit = evaluateOutreachDeliverabilityCircuitBreaker(rows, base, { referenceDate: new Date(nowMs) });
  const adaptive = computeAdaptiveOutreachWarmupDailyCap(rows, base);
  // A spam complaint sets the adaptive cap to 0 on its own. No trial reopens that.
  const complained = rows.some((r) =>
    /complain/i.test(String(r.last_error || '')) || r.metadata?.spamComplaintAt || r.metadata?.complained);
  if (complained) return { deliverabilityCircuit, adaptive, cap: 0, paused: 'complaint' };
  if (deliverabilityCircuit.state === 'paused_high_bounce' || adaptive <= 0) {
    const cap = outreachTrialCap(rows, nowMs);
    return { deliverabilityCircuit, adaptive, cap, paused: cap > 0 ? null : 'bounces' };
  }
  const ramp = outreachRampCap(rows, nowMs);
  return { deliverabilityCircuit, adaptive, paused: null,
    cap: deliverabilityCircuit.state === 'throttled' ? Math.min(deliverabilityCircuit.effectiveDailyCap, adaptive, ramp) : Math.min(adaptive, ramp) };
}

/** The same answer read from the database: { cap, sent, left, paused }. Unreadable means none may leave. */
export async function readOutreachAllowance(db, nowMs = Date.now()) {
  const { data, error } = await db.from('growth_auto_outreach_queue')
    .select('id, outreach_status, touch1_sent_at, updated_at, human_click_count, demo_launched_at, last_error, metadata')
    .gte('touch1_sent_at', new Date(nowMs - 7 * 86400000).toISOString()).limit(1000);
  if (error || !Array.isArray(data)) return { cap: 0, sent: 0, left: 0, paused: 'unreadable' };
  const { cap, paused } = outreachAllowance(data, nowMs);
  const sent = data.filter((r) => nowMs - Date.parse(r.touch1_sent_at) < 86400000).length;
  const breaker = await checkGrowthDeliverabilityCircuitBreaker(db, { referenceDate: new Date(nowMs) });
  const stopped = paused || (breaker?.tripped ? 'bounces' : null);
  return { cap: stopped ? 0 : cap, sent, left: stopped ? 0 : Math.max(0, cap - sent), paused: stopped };
}

export function computeAdaptiveOutreachWarmupDailyCap(recentRows = [], baseDailyCap = 90) {
  const safeBase = Math.max(0, Math.floor(Number(baseDailyCap) || 90));
  if (safeBase <= 0) return 0;

  const EXCLUDED_NON_SENT_STATUSES = new Set(['skipped', 'failed', 'queued', 'sending']);
  const SENT_STATUSES = new Set([
    'touch1_sent',
    'touch2_sent',
    'touch3_sent',
    'clicked',
    'replied',
    'claimed',
    'converted',
    'bounced',
    'unsubscribed',
    'complained',
  ]);
  const sentList = (Array.isArray(recentRows) ? recentRows : []).filter((r) => {
    if (!r || typeof r !== 'object') return false;
    const st = String(r.outreach_status || '').trim().toLowerCase();
    const isBouncedOrComplained =
      r.bounced === true ||
      r.complained === true ||
      r.spam_complaint === true ||
      st === 'bounced' ||
      st === 'complained';
    if (!isBouncedOrComplained && EXCLUDED_NON_SENT_STATUSES.has(st)) return false;
    if (isBouncedOrComplained || r.touch1_sent_at != null) return true;
    if (r.touch1_sent_at === undefined) {
      return SENT_STATUSES.has(st);
    }
    return false;
  });

  const sent = sentList.length;
  const bounced = sentList.filter(
    (r) =>
      r.bounced === true ||
      String(r.outreach_status || '').trim().toLowerCase() === 'bounced' ||
      /bounce/i.test(String(r.last_error || ''))
  ).length;
  const delivered = Math.max(0, sent - bounced);
  const complaints = sentList.filter(
    (r) =>
      r.complained === true ||
      r.spam_complaint === true ||
      Boolean(r.complained_at) ||
      Boolean(r.metadata?.spamComplaintAt) ||
      Boolean(r.metadata?.complained) ||
      String(r.outreach_status || '').trim().toLowerCase() === 'complained' ||
      /complain/i.test(String(r.last_error || ''))
  ).length;
  const humanClicks = sentList.filter(
    (r) =>
      Number(r.human_click_count || 0) >= 1 ||
      Boolean(r.demo_launched_at) ||
      ['replied', 'claimed', 'converted'].includes(
        String(r.outreach_status || '').trim().toLowerCase()
      )
  ).length;

  const bounceRate = sent > 0 ? bounced / sent : 0;
  const complaintRate = sent > 0 ? complaints / sent : 0;
  const humanClickRate = delivered > 0 ? humanClicks / delivered : 0;
  void humanClickRate;

  if ((sent >= 20 && bounceRate >= 0.05) || (sent > 0 && complaintRate >= 0.002)) {
    return 0;
  }
  if (sent < 15) {
    return Math.min(safeBase, 45);
  }
  if (complaints === 0 && bounceRate < 0.02 && sent >= 25 && humanClicks >= 2) {
    return Math.min(125, Math.round(safeBase * 1.35));
  }
  if (bounceRate >= 0.03) {
    return Math.max(10, Math.floor(safeBase / 2));
  }
  return safeBase;
}

/**
 * Closed-Loop Self-Optimizing Vertical Allocator (Phase 18 #5d):
 * Ranks Touch 1 candidates and scraper batch budgets dynamically from trailing 30d
 * engagement & conversion velocity (`human_click_count`, `demo_launched_at`,
 * `replied_at`, `trial_provisioned_at`), with equilibrium priors ensuring
 * `player_demand_trigger`, `inbound_referral`, and `charities` dispatch first.
 */
export function computeVerticalYieldPriority(recentOutreachRows = []) {
  const SOURCE_PRIORS = Object.freeze({
    player_demand_trigger: 1.45,
    inbound_referral: 1.4,
    charity_event_website: 1.15,
    propublica_nonprofit: 1.12,
    poker_venue_website: 1.05,
    club_website: 1.05,
    poker_series_website: 1.02,
    bar_league_network: 0.98,
    charitable_gaming_supplier: 1.08,
    public_web_scrape: 0.9,
  });
  const VERTICAL_PRIORS = Object.freeze({
    charities: 1.2,
    poker_clubs: 1.15,
    casino_vendors: 1.08,
    bar_leagues: 1.02,
    home_games: 0.96,
    college_corporate: 0.94,
    creators: 0.92,
  });

  const byVertical = {};
  const bySource = {};
  const EXCLUDED = new Set(['skipped', 'failed', 'queued', 'sending']);

  for (const r of Array.isArray(recentOutreachRows) ? recentOutreachRows : []) {
    if (!r || typeof r !== 'object') continue;
    const st = String(r.outreach_status || '').trim().toLowerCase();
    if (EXCLUDED.has(st) && r.touch1_sent_at == null) continue;
    const vert = String(r.vertical || 'poker_clubs').trim().toLowerCase() || 'poker_clubs';
    const src = String(r.source_type || 'public_web_scrape').trim().toLowerCase() || 'public_web_scrape';

    if (!byVertical[vert]) byVertical[vert] = { sent: 0, points: 0, conversions: 0 };
    if (!bySource[src]) bySource[src] = { sent: 0, points: 0, conversions: 0 };

    byVertical[vert].sent += 1;
    bySource[src].sent += 1;

    let rowPoints = 0;
    if (Number(r.human_click_count || 0) > 0) rowPoints += 1.0;
    if (r.demo_launched_at) rowPoints += 2.5;
    if (r.replied_at || st === 'replied') rowPoints += 3.5;
    if (r.trial_provisioned_at || st === 'converted' || st === 'claimed') {
      rowPoints += 6.0;
      byVertical[vert].conversions += 1;
      bySource[src].conversions += 1;
    }
    if (st === 'bounced') rowPoints -= 1.5;

    byVertical[vert].points += rowPoints;
    bySource[src].points += rowPoints;
  }

  const prioritiesByVertical = {};
  for (const vert of new Set([...Object.keys(VERTICAL_PRIORS), ...Object.keys(byVertical)])) {
    const prior = VERTICAL_PRIORS[vert] ?? 0.95;
    const rec = byVertical[vert] || { sent: 0, points: 0, conversions: 0 };
    // Anchored empirical Bayes score: prior weight 6 sends
    const score = (prior * 6 + Math.max(0, rec.points)) / (6 + rec.sent);
    prioritiesByVertical[vert] = Number(score.toFixed(4));
  }

  const prioritiesBySourceType = {};
  for (const src of new Set([...Object.keys(SOURCE_PRIORS), ...Object.keys(bySource)])) {
    const prior = SOURCE_PRIORS[src] ?? 0.95;
    const rec = bySource[src] || { sent: 0, points: 0, conversions: 0 };
    const score = (prior * 6 + Math.max(0, rec.points)) / (6 + rec.sent);
    prioritiesBySourceType[src] = Number(score.toFixed(4));
  }

  const rankedVerticals = Object.keys(prioritiesByVertical).sort(
    (a, b) => prioritiesByVertical[b] - prioritiesByVertical[a]
  );

  const scoreCandidate = (row) => {
    if (!row || typeof row !== 'object') return 0;
    const vert = String(row.vertical || 'poker_clubs').trim().toLowerCase();
    const src = String(row.source_type || 'public_web_scrape').trim().toLowerCase();
    const vScore = prioritiesByVertical[vert] ?? VERTICAL_PRIORS[vert] ?? 0.95;
    const sScore = prioritiesBySourceType[src] ?? SOURCE_PRIORS[src] ?? 0.95;
    const demandBonus =
      Number(row?.metadata?.playerRequestCount || row?.metadata?.localPlayerDemandCount || 0) >= 3
        ? 0.35
        : 0;
    return Number((vScore * 0.55 + sScore * 0.45 + demandBonus).toFixed(4));
  };

  return {
    prioritiesByVertical,
    prioritiesBySourceType,
    rankedVerticals,
    scoreCandidate,
  };
}

export function selectOutreachSubjectVariantBandit(banditStats = [], seedKey = '') {
  const arms = ['a', 'b', 'c'];
  const stats = {
    a: { wins: 0, trials: 0, score: 1 / 3 },
    b: { wins: 0, trials: 0, score: 1 / 3 },
    c: { wins: 0, trials: 0, score: 1 / 3 },
  };
  const WIN_STATUSES = new Set(['replied', 'claimed', 'converted']);

  if (Array.isArray(banditStats)) {
    for (const r of banditStats) {
      if (!r || typeof r !== 'object') continue;
      const v = String(r.subject_variant ?? r.subjectVariant ?? '').trim().toLowerCase();
      if (!arms.includes(v)) continue;
      const st = String(r.outreach_status || '').trim().toLowerCase();
      if ((st === 'queued' || st === 'skipped') && r.touch1_sent_at == null) continue;
      stats[v].trials += 1;
      const isWin =
        Number(r.human_click_count || 0) > 0 ||
        Boolean(r.demo_launched_at) ||
        WIN_STATUSES.has(st);
      if (isWin) stats[v].wins += 1;
    }
  } else if (banditStats && typeof banditStats === 'object') {
    const srcObj =
      banditStats.variants && typeof banditStats.variants === 'object'
        ? banditStats.variants
        : banditStats;
    for (const v of arms) {
      const entry = srcObj[v] && typeof srcObj[v] === 'object' ? srcObj[v] : {};
      stats[v].trials = Math.max(
        0,
        Number(entry.trials ?? entry.sent ?? entry.touch1Sent ?? entry.sends ?? entry.total ?? 0)
      );
      stats[v].wins = Math.max(
        0,
        Number(
          entry.wins ??
            entry.humanClicks ??
            entry.human_clicks ??
            entry.clicks ??
            entry.conversions ??
            0
        )
      );
    }
  }

  for (const v of arms) {
    stats[v].score = (stats[v].wins + 1) / (stats[v].trials + 3);
  }

  const totalTrials = stats.a.trials + stats.b.trials + stats.c.trials;
  const digest = createHash('sha256').update(String(seedKey ?? '')).digest();

  if (totalTrials >= 30) {
    const ranked = [...arms].sort(
      (x, y) => stats[y].score - stats[x].score || arms.indexOf(x) - arms.indexOf(y)
    );
    const [winner, runnerUp, thirdArm] = ranked;
    const runnerUpScore = stats[runnerUp].score;
    const relativeLift =
      runnerUpScore > 0 ? (stats[winner].score - runnerUpScore) / runnerUpScore : 0;
    if (relativeLift >= 0.2) {
      const bucket = digest.readUInt32BE(0) % 10;
      if (bucket <= 7) return winner;
      if (bucket === 8) return runnerUp;
      return thirdArm;
    }
  }

  const hExplore = digest.readUInt32BE(0);
  const hTie = digest.readUInt32BE(4);
  const rot = hTie % 3;
  const orderedArms = [arms[rot], arms[(rot + 1) % 3], arms[(rot + 2) % 3]];
  const shouldExplore = hExplore % 4 === 0;

  if (shouldExplore) {
    let bestArm = orderedArms[0];
    let minTrials = stats[bestArm].trials;
    for (let i = 1; i < orderedArms.length; i += 1) {
      const cand = orderedArms[i];
      if (stats[cand].trials < minTrials) {
        minTrials = stats[cand].trials;
        bestArm = cand;
      }
    }
    return bestArm;
  }

  let bestArm = orderedArms[0];
  let maxScore = stats[bestArm].score;
  for (let i = 1; i < orderedArms.length; i += 1) {
    const cand = orderedArms[i];
    if (stats[cand].score - maxScore > 1e-12) {
      maxScore = stats[cand].score;
      bestArm = cand;
    }
  }
  return bestArm;
}

function formatSeriesKickoffWindowLabel(rawSeriesStart, referenceDate = new Date()) {
  const clean = String(rawSeriesStart || '').trim();
  if (!clean) return null;
  const startMs = /^\d{4}-\d{2}-\d{2}$/.test(clean)
    ? Date.parse(`${clean}T12:00:00Z`)
    : Date.parse(clean);
  if (!Number.isFinite(startMs)) return null;
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const refMs = refDate.getTime();
  if (!Number.isFinite(refMs)) return null;
  const daysAhead = (startMs - refMs) / (24 * 60 * 60 * 1000);
  if (daysAhead < 0.5 || daysAhead > 75.5) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(startMs));
}

function buildSelfServeClubRegisterUrl(row, org, token, pokerTables = null) {
  const params = new URLSearchParams({ tier: 'club' });
  if (org && org !== 'Your Poker Room') params.set('org', org.slice(0, 80));
  if (row?.city) params.set('city', String(row.city).trim().slice(0, 50));
  if (row?.state) params.set('state', String(row.state).trim().slice(0, 16));
  if (row?.venue_id) params.set('venueId', String(row.venue_id));
  if (Number(pokerTables) > 0) params.set('tables', String(Math.round(Number(pokerTables))));
  if (token) params.set('outreach', token);
  return `${SITE_ORIGIN}/commander/register?${params.toString()}`;
}

function resolveProspectVerticalDemoUrl(row, org, token) {
  const rawDemo = String(row?.demo_url || row?.demoUrl || '').trim();
  if (rawDemo) {
    try {
      const parsed = rawDemo.startsWith('/') ? new URL(rawDemo, SITE_ORIGIN) : new URL(rawDemo);
      if (parsed.origin === SITE_ORIGIN && parsed.pathname !== '/commander/demo') {
        return parsed.href;
      }
    } catch {
      /* fall through to vertical resolver */
    }
  }
  return `${SITE_ORIGIN}${resolveVerticalClubJaqkDemoPath(row?.vertical, {
    orgName: org && org !== 'Your Poker Room' ? org : row?.organization_name || '',
    outreachToken: token || row?.tracking_token || '',
    sourceType: row?.source_type || row?.sourceType || '',
    seriesId: row?.series_id ?? row?.seriesId ?? null,
  })}`;
}

function buildDirectPrefilledDemoUrl(row, org, pokerTables, token) {
  const baseDemo = resolveProspectVerticalDemoUrl(row, org, token);
  let parsed;
  try {
    parsed = baseDemo.startsWith('/') ? new URL(baseDemo, SITE_ORIGIN) : new URL(baseDemo);
    if (parsed.origin !== SITE_ORIGIN) {
      parsed = new URL(
        resolveVerticalClubJaqkDemoPath(row?.vertical, {
          orgName: org,
          outreachToken: token,
          sourceType: row?.source_type || row?.sourceType || '',
          seriesId: row?.series_id ?? row?.seriesId ?? null,
        }),
        SITE_ORIGIN
      );
    }
  } catch {
    parsed = new URL('/commander/tables?demo=jaqk&fast=1&role=owner', SITE_ORIGIN);
  }
  if (org && org !== 'Your Poker Room' && !parsed.searchParams.get('org')) {
    parsed.searchParams.set('org', org.slice(0, 80));
  }
  if (row?.city && !parsed.searchParams.get('city')) {
    parsed.searchParams.set('city', String(row.city).trim().slice(0, 50));
  }
  if (row?.state && !parsed.searchParams.get('state')) {
    parsed.searchParams.set('state', String(row.state).trim().slice(0, 16));
  }
  if (row?.venue_id && !parsed.searchParams.get('venueId')) {
    parsed.searchParams.set('venueId', String(row.venue_id));
  }
  if (Number(pokerTables) > 0 && !parsed.searchParams.get('tables')) {
    parsed.searchParams.set('tables', String(Math.round(Number(pokerTables))));
  }
  if (token && !parsed.searchParams.get('outreach')) {
    parsed.searchParams.set('outreach', token);
  }
  return parsed.href;
}

function buildPrefilledRoiCalculatorUrl(row, org, pokerTables, token) {
  const params = new URLSearchParams();
  if (org && org !== 'Your Poker Room') params.set('org', org.slice(0, 80));
  if (row?.city) params.set('city', String(row.city).trim().slice(0, 50));
  if (row?.state) params.set('state', String(row.state).trim().slice(0, 16));
  if (Number(pokerTables) > 0) params.set('tables', String(Math.round(Number(pokerTables))));
  if (token) params.set('outreach', token);
  const qs = params.toString();
  return `${SITE_ORIGIN}/club-commander/poker-room-roi-calculator${qs ? `?${qs}` : ''}`;
}

export function slugifyOutreachPreviewSlug(row, org = '') {
  const meta =
    row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? row.metadata
      : {};
  const rawSlug = String(meta.venueSlug || row?.venue_slug || org || 'live-floor')
    .trim()
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return rawSlug || 'live-floor';
}

const EXPLICIT_SPANISH_POKER_TERM_PATTERNS = Object.freeze([
  /\btorneos?\s+de\s+poker\b/i,
  /\bclub\s+de\s+poker\b/i,
  /\bmesas?\s+de\s+efectivo\b/i,
  /\bpozo\s+garantizado\b/i,
  /\bsala\s+de\s+poker\b/i,
  /\b(?:estructura|reloj|nivel(?:es)?)\s+de\s+ciegas\b/i,
  /\blista\s+de\s+espera\b/i,
  /\bnoche\s+de\s+poker\b/i,
  /\bbolsa\s+de\s+premios\b/i,
  /\bjugadores\s+de\s+poker\b/i,
]);

const EXPLICIT_PORTUGUESE_POKER_TERM_PATTERNS = Object.freeze([
  /\btorneios?\s+de\s+poker\b/i,
  /\bclube\s+de\s+poker\b/i,
  /\bpremiacao\s+garantida\b/i,
  /\bmesas?\s+de\s+cash\b/i,
  /\b(?:relogio|estrutura)\s+de\s+blinds\b/i,
  /\bfila\s+de\s+espera\b/i,
  /\bnoite\s+de\s+poker\b/i,
  /\binscricoes\s+abertas\b/i,
  /\bjogadores\s+de\s+poker\b/i,
  /\bpote\s+garantido\b/i,
]);

/**
 * Detects Spanish (`'es'`) or Portuguese (`'pt'`) organizer outreach locale preference,
 * strictly requiring `>= 2` explicit Spanish/Portuguese poker terms so US city names
 * (`El Paso`, `Las Vegas`, `San Antonio`, `Los Angeles`, `Santa Fe`) NEVER false-trigger.
 */
export function detectOrganizerLocalePreference(input = {}, extraText = '') {
  const parts = [];
  if (typeof input === 'string') {
    parts.push(input);
  } else if (input && typeof input === 'object') {
    const meta =
      input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
        ? input.metadata
        : {};
    parts.push(
      input.text || '',
      input.pageText || '',
      input.raw_text || '',
      input.organization_name || '',
      input.organizationName || '',
      input.prospect_name || '',
      meta.pageSnippet || '',
      meta.pageText || '',
      meta.domEvidence?.snippet || ''
    );
    if (input.html) {
      parts.push(stripHtmlToPlainText(input.html));
    }
  }
  if (extraText) {
    parts.push(String(extraText));
  }

  const normalized = parts
    .filter(Boolean)
    .join(' ')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (!normalized.trim()) return 'en';

  let esHits = 0;
  for (const re of EXPLICIT_SPANISH_POKER_TERM_PATTERNS) {
    if (re.test(normalized)) esHits += 1;
  }
  let ptHits = 0;
  for (const re of EXPLICIT_PORTUGUESE_POKER_TERM_PATTERNS) {
    if (re.test(normalized)) ptHits += 1;
  }

  if (ptHits >= 2 && ptHits > esHits) return 'pt';
  if (esHits >= 2) return 'es';
  if (ptHits >= 2) return 'pt';
  return 'en';
}

export function buildPersonalizedFloorPreviewUrl(
  row,
  org,
  token,
  pokerTables = null,
  locale = 'en'
) {
  const slug = slugifyOutreachPreviewSlug(row, org);
  const params = new URLSearchParams();
  const cleanLocale = String(locale || '').trim().toLowerCase();
  if (cleanLocale === 'es' || cleanLocale === 'pt') {
    params.set('lang', cleanLocale);
  }
  const cleanOrg = String(org || row?.organization_name || '').trim();
  if (cleanOrg && cleanOrg !== 'Your Poker Room') params.set('org', cleanOrg.slice(0, 80));
  if (row?.city) params.set('city', String(row.city).trim().slice(0, 50));
  if (row?.state) params.set('state', String(row.state).trim().slice(0, 16));
  if (Number(pokerTables) > 0) params.set('tables', String(Math.round(Number(pokerTables))));
  if (token) params.set('outreach', String(token));
  const qs = params.toString();
  return `${SITE_ORIGIN}/preview/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`;
}

export function buildOneClickSetupBookingUrl(row, org, token, pokerTables = null) {
  const params = new URLSearchParams({ book: '1' });
  const cleanOrg = String(org || row?.organization_name || '').trim();
  if (cleanOrg && cleanOrg !== 'Your Poker Room') params.set('org', cleanOrg.slice(0, 80));
  if (row?.city) params.set('city', String(row.city).trim().slice(0, 50));
  if (row?.state) params.set('state', String(row.state).trim().slice(0, 16));
  if (Number(pokerTables) > 0) params.set('tables', String(Math.round(Number(pokerTables))));
  if (token) params.set('outreach', String(token));
  return `${SITE_ORIGIN}/start/poker-club?${params.toString()}`;
}

/**
 * Dynamic Operational Pain-Point Personalization Hook (Phase 18 #4):
 * Uses verified structured signals on `row` / `row.metadata` (player demand requests,
 * upcoming series/gala dates, table count, charity 501(c)(3) gala format, or live
 * waitlist walkaway reduction) to produce an authentic operator-specific hook.
 */
export function buildOperationalPainPointHook(row, options = {}) {
  const meta =
    row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? row.metadata
      : {};
  const org = sanitizeDashes(
    String(
      row?.organization_name ||
        row?.organizationName ||
        row?.prospect_name ||
        row?.prospectName ||
        'your room'
    ).trim()
  );
  const loc = sanitizeDashes([row?.city, row?.state].filter(Boolean).join(', '));
  const vertical = String(row?.vertical || 'poker_clubs').trim().toLowerCase();
  const demandCount = Math.max(
    Number(options?.localPlayerDemandCount || 0),
    Number(row?.localPlayerDemandCount || 0),
    Number(meta.playerRequestCount || 0),
    Number(meta.localPlayerDemandCount || 0)
  );
  const tables = Math.round(
    Number(options?.pokerTables ?? row?.pokerTables ?? meta.pokerTables ?? row?.table_count ?? 0) ||
      0
  );
  const featuredTournament = sanitizeDashes(
    String(
      options?.featuredTournamentLabel ??
        row?.featuredTournamentLabel ??
        meta.featuredTournamentLabel ??
        ''
    ).trim()
  );
  const kickoffDate = formatSeriesKickoffWindowLabel(
    options?.seriesStartDate ?? row?.seriesStartDate ?? meta.seriesStartDate ?? meta.start_date,
    options?.referenceDate || new Date()
  );

  if (
    meta.peakFloorCrunch &&
    typeof meta.peakFloorCrunch === 'object' &&
    meta.peakFloorCrunch.trigger &&
    meta.peakFloorCrunch.trigger !== 'none' &&
    typeof meta.peakFloorCrunch.hookLine === 'string' &&
    meta.peakFloorCrunch.hookLine.trim()
  ) {
    return sanitizeDashes(meta.peakFloorCrunch.hookLine.trim());
  }

  if (demandCount >= 3) {
    return sanitizeDashes(
      `${Math.round(demandCount)} local players${loc ? ` around ${loc}` : ''} have been checking live poker schedules and waitlists before driving out, and rooms cut peak-hour phone-in walkaways dramatically when players see live seat movement on their phones.`
    );
  }
  if (vertical === 'charities' || /\b(?:501\s*\(?c\)?\s*\(?3\)?|charity|gala|foundation|rotary|elks|knights)\b/i.test(org)) {
    return sanitizeDashes(
      `Charity 501(c)(3) poker galas lose momentum fast when check-in seat draws bottleneck at the door or blind levels drift past the 3.5-hour donor window${kickoffDate ? ` ahead of ${kickoffDate}` : ''}.`
    );
  }
  if (kickoffDate || featuredTournament) {
    const eventDesc = featuredTournament || `your ${kickoffDate} kickoff`;
    return sanitizeDashes(
      `During busy tournament windows like ${eventDesc}, cutting cage registration lines and syncing multi-table Smart TV blind clocks keeps late-reg players seated instead of waiting at the desk.`
    );
  }
  if (tables >= 4) {
    return sanitizeDashes(
      `Across a ${tables}-table floor, replacing legacy per-table monthly fees and phone-in waitlist bottlenecks with live mobile seat alerts keeps tables full during shift changes.`
    );
  }
  if (vertical === 'bar_leagues' || vertical === 'home_games') {
    return sanitizeDashes(
      `Weekly league nights run smoother when QR table check-ins, Smart TV blind timers, and automatic season point standings update themselves without spreadsheet work.`
    );
  }
  return sanitizeDashes(
    `Independent poker rooms${loc ? ` in ${loc}` : ''} lose seats every Friday night when players cannot see live cash waitlist movement before deciding where to drive.`
  );
}

export function buildAutonomousProspectOutreachEmail(
  row,
  {
    touchNumber = null,
    unsubUrl = null,
    unsubscribeUrl = null,
    featuredTournamentLabel = null,
    cashStakesLabel = null,
    pokerTables = null,
    localPlayerDemandCount = null,
    demoSurfacesExplored = null,
    subjectVariant = null,
    seriesStartDate = null,
    referredByEmail = null,
    referenceDate = null,
    locale = null,
    pageText = '',
  } = {}
) {
  const effectiveTouch = touchNumber ?? row?.touchNumber ?? 1;
  const prospectEmail = String(
    row?.prospect_email || row?.prospectEmail || row?.recipientEmail || ''
  ).trim();
  const cleanProspectEmailLower = prospectEmail.toLowerCase();
  const providedUnsub =
    unsubUrl || unsubscribeUrl || row?.unsubUrl || row?.unsubscribeUrl || null;
  const effectiveUnsubUrl =
    providedUnsub && String(providedUnsub).includes('?t=')
      ? providedUnsub
      : buildGrowthUnsubscribeUrl(
          cleanProspectEmailLower ? `email:${cleanProspectEmailLower}` : row?.contact_key || null,
          cleanProspectEmailLower ? `email:${cleanProspectEmailLower}` : null
        );
  const org = sanitizeDashes(
    String(
      row?.organization_name ||
        row?.organizationName ||
        row?.prospect_name ||
        row?.prospectName ||
        'Your Poker Room'
    ).trim()
  );
  const resolvedLocale = ['es', 'pt'].includes(String(locale || '').trim().toLowerCase())
    ? String(locale).trim().toLowerCase()
    : detectOrganizerLocalePreference(row, pageText);
  const locationLabel = sanitizeDashes([row?.city, row?.state].filter(Boolean).join(', '));
  const token = String(row?.tracking_token || row?.trackingToken || '').trim();
  const segment = resolveOutreachSegment(row);
  const meta =
    row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? row.metadata
      : {};

  const effTournament = sanitizeDashes(
    String(
      featuredTournamentLabel ??
        row?.featuredTournamentLabel ??
        meta.featuredTournamentLabel ??
        ''
    ).trim()
  );
  const effCashStakes = sanitizeDashes(
    String(cashStakesLabel ?? row?.cashStakesLabel ?? meta.cashStakesLabel ?? '').trim()
  );
  const rawTables = Number(pokerTables ?? row?.pokerTables ?? meta.pokerTables ?? 0);
  const effPokerTables = Number.isFinite(rawTables) && rawTables > 0 ? Math.round(rawTables) : null;
  const rawDemand = Number(
    localPlayerDemandCount ?? row?.localPlayerDemandCount ?? meta.localPlayerDemandCount ?? 0
  );
  const effDemandCount = Number.isFinite(rawDemand) && rawDemand >= 3 ? Math.round(rawDemand) : 0;
  const demandAreaLabel = locationLabel || sanitizeDashes(String(row?.state || 'your area').trim());

  const resolvedVerticalDemoUrl = resolveProspectVerticalDemoUrl(row, org, token);
  const liveDemoClickUrl = buildTrackedOutreachClickUrl(token, resolvedVerticalDemoUrl);
  const prebuiltClickUrl = buildTrackedOutreachClickUrl(
    token,
    row?.prebuilt_asset_url || row?.prebuiltAssetUrl || resolvedVerticalDemoUrl
  );
  const selfServeRegisterUrl = buildSelfServeClubRegisterUrl(row, org, token, effPokerTables);
  const roiCalculatorUrl = buildPrefilledRoiCalculatorUrl(row, org, effPokerTables, token);
  const floorPreviewUrl = buildPersonalizedFloorPreviewUrl(
    row,
    org,
    token,
    effPokerTables,
    resolvedLocale
  );
  const setupBookingUrl = buildOneClickSetupBookingUrl(row, org, token, effPokerTables);

  if (
    (resolvedLocale === 'es' || resolvedLocale === 'pt') &&
    (effectiveTouch === 1 || effectiveTouch === 2 || effectiveTouch === 3)
  ) {
    const locSuffix = locationLabel ? ` (${locationLabel})` : '';
    const isPt = resolvedLocale === 'pt';
    let locSubject = '';
    let locGreeting = '';
    let locIntro = '';
    let locValue = '';
    let locPrimaryCta = '';
    let locPreviewLabel = '';
    let locBookLabel = '';
    let locSelfServePrefix = '';
    let locSelfServeLabel = '';
    let locClosing = '';
    let locSignoff = '';
    let locFooterPrefix = '';
    let locUnsubLabel = '';

    if (isPt) {
      locGreeting = `Ola equipe do ${org},`;
      locPrimaryCta = `Abrir Sala Ao Vivo 24/7 Club JAQK Para ${org}`;
      locPreviewLabel = `Previa Da Sala ${org} Sem Login`;
      locBookLabel = `Agendar Chamada De Configuracao De 10 Min`;
      locSelfServePrefix = 'Prefere configurar agora?';
      locSelfServeLabel = 'Iniciar Configuracao Do Clube';
      locSignoff = 'Atenciosamente,<br>Dan<br>Founder, Smarter.Poker';
      locFooterPrefix = 'Enviado ao contato publico do organizador';
      locUnsubLabel = 'Cancelar inscricao com 1 clique';

      if (effectiveTouch === 1) {
        locSubject = sanitizeDashes(
          `${org}${locSuffix} - fila de espera ao vivo e relogio de blinds Smart TV`
        );
        locIntro = sanitizeDashes(
          `Criamos o Smarter.Poker para que jogadores consultem mesas de cash, fila de espera ao vivo e torneios de poker com relogio de blinds antes de sair de casa para ${org}.`
        );
        locValue = sanitizeDashes(
          `Preparamos uma previa interativa sem login para ${org} com painel de fila de espera, relogio de blinds para Smart TV e ferramentas de salao para sua equipe testar em 30 segundos.`
        );
        locClosing =
          'Se quiser que nossa equipe carregue suas estruturas de blinds ou grade de torneios, basta responder a este email.';
      } else if (effectiveTouch === 2) {
        locSubject = sanitizeDashes(
          `Acompanhamento rapido para ${org} - previa da sala de poker ao vivo`
        );
        locIntro = sanitizeDashes(
          `Enviando um breve acompanhamento caso minha primeira mensagem tenha chegado durante um turno movimentado no ${org}.`
        );
        locValue = sanitizeDashes(
          `A previa ao vivo 24/7 com fila de espera digital e relogio de blinds para Smart TV continua disponivel abaixo sem necessidade de login.`
        );
        locClosing =
          'Responda a este email a qualquer momento se quiser que configuremos sua grade de torneios.';
      } else {
        locSubject = sanitizeDashes(
          `Encerrando contato para ${org}${locSuffix} - previa da sala ao vivo`
        );
        locIntro = sanitizeDashes(
          `Enviando uma ultima nota breve e sem pressao para nao ocupar a caixa de entrada do ${org}.`
        );
        locValue = sanitizeDashes(
          `Quando fizer sentido para sua operacao, a previa personalizada do ${org} (fila de espera, relogio de blinds Smart TV e caixa) permanece aberta abaixo.`
        );
        locClosing =
          'Nao precisa responder se nao for o momento ideal - desejamos otimas mesas e torneios para sua equipe.';
      }
    } else {
      locGreeting = `Hola equipo de ${org},`;
      locPrimaryCta = `Abrir Sala En Vivo 24/7 Club JAQK Para ${org}`;
      locPreviewLabel = `Vista Previa De Sala ${org} Sin Login`;
      locBookLabel = `Agendar Llamada De Configuracion De 10 Min`;
      locSelfServePrefix = 'Prefiere configurarlo directamente?';
      locSelfServeLabel = 'Iniciar Configuracion Del Club';
      locSignoff = 'Saludos,<br>Dan<br>Founder, Smarter.Poker';
      locFooterPrefix = 'Enviado al contacto publico del organizador';
      locUnsubLabel = 'Cancelar suscripcion en 1 clic';

      if (effectiveTouch === 1) {
        locSubject = sanitizeDashes(
          `${org}${locSuffix} - lista de espera en vivo y reloj de ciegas Smart TV`
        );
        locIntro = sanitizeDashes(
          `Construimos Smarter.Poker para que los jugadores revisen mesas de efectivo, lista de espera en vivo y torneos de poker con reloj de ciegas antes de manejar hacia ${org}.`
        );
        locValue = sanitizeDashes(
          `Preparamos una vista previa interactiva sin login para ${org} con lista de espera digital, reloj de ciegas para Smart TV y control de piso para que su equipo lo pruebe en 30 segundos.`
        );
        locClosing =
          'Si desea que carguemos sus estructuras de ciegas o calendario de torneos personalmente, solo responda a este correo.';
      } else if (effectiveTouch === 2) {
        locSubject = sanitizeDashes(
          `Seguimiento breve para ${org} - vista previa de sala de poker en vivo`
        );
        locIntro = sanitizeDashes(
          `Le envio un breve seguimiento por si mi primer mensaje llego durante un turno ocupado en ${org}.`
        );
        locValue = sanitizeDashes(
          `La sala de muestra en vivo 24/7 con lista de espera y reloj de ciegas para Smart TV sigue abierta abajo sin necesidad de iniciar sesion.`
        );
        locClosing =
          'Responda a este correo cuando guste si desea que carguemos su calendario de torneos.';
      } else {
        locSubject = sanitizeDashes(
          `Cerrando el ciclo para ${org}${locSuffix} - vista previa en vivo`
        );
        locIntro = sanitizeDashes(
          `Envio una ultima nota breve y sin compromiso para no saturar la bandeja de entrada de ${org}.`
        );
        locValue = sanitizeDashes(
          `Cuando sea buen momento para su equipo, la vista previa personalizada de ${org} (lista de espera, reloj de ciegas Smart TV y caja) sigue disponible abajo.`
        );
        locClosing =
          'No hace falta responder si ahora no es el momento adecuado - mucho exito en sus mesas y torneos.';
      }
    }

    const locHtml = [
      '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">',
      `<p style="margin:0 0 14px;">${escapeHtml(locGreeting)}</p>`,
      `<p style="margin:0 0 14px;">${escapeHtml(locIntro)}</p>`,
      `<p style="margin:0 0 16px;">${escapeHtml(locValue)}</p>`,
      `<p style="margin:0 0 10px;"><a href="${escapeHtml(floorPreviewUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">${escapeHtml(locPreviewLabel)}</a></p>`,
      `<p style="margin:0 0 10px;font-size:14px;"><a href="${escapeHtml(liveDemoClickUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">${escapeHtml(locPrimaryCta)}</a></p>`,
      `<p style="margin:0 0 10px;font-size:14px;"><a href="${escapeHtml(setupBookingUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">${escapeHtml(locBookLabel)}</a></p>`,
      `<p style="margin:0 0 16px;font-size:14px;color:#374151;">${escapeHtml(locSelfServePrefix)} <a href="${escapeHtml(selfServeRegisterUrl)}" style="color:#1d4ed8;text-decoration:underline;">${escapeHtml(locSelfServeLabel)}</a></p>`,
      `<p style="margin:0 0 16px;">${escapeHtml(locClosing)}</p>`,
      `<p style="margin:0 0 22px;">${locSignoff}</p>`,
      '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
      `${escapeHtml(locFooterPrefix)} ${escapeHtml(prospectEmail)}. <a href="${escapeHtml(effectiveUnsubUrl)}" style="color:#4b5563;">${escapeHtml(locUnsubLabel)}</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const locText = sanitizeDashes(
      [
        locGreeting,
        '',
        locIntro,
        '',
        locValue,
        '',
        `${locPreviewLabel}: ${floorPreviewUrl}`,
        `${locPrimaryCta}: ${liveDemoClickUrl}`,
        `${locBookLabel}: ${setupBookingUrl}`,
        `${locSelfServeLabel}: ${selfServeRegisterUrl}`,
        '',
        locClosing,
        '',
        isPt ? 'Atenciosamente,' : 'Saludos,',
        'Dan',
        'Founder, Smarter.Poker',
        '',
        `${locUnsubLabel}: ${effectiveUnsubUrl}`,
        FOOTER_POSTAL_LINE,
      ].join('\n')
    );

    return {
      subject: locSubject,
      html: locHtml,
      text: locText,
      locale: resolvedLocale,
      segment,
      primaryActionUrl: floorPreviewUrl,
      liveDemoClickUrl,
      floorPreviewUrl,
      setupBookingUrl,
      selfServeRegisterUrl,
      roiCalculatorUrl,
      operationalHook: locIntro,
      subjectVariant: null,
    };
  }
  const operationalHook = buildOperationalPainPointHook(row, {
    localPlayerDemandCount: effDemandCount,
    pokerTables: effPokerTables,
    featuredTournamentLabel: effTournament,
    cashStakesLabel: effCashStakes,
    seriesStartDate,
    referenceDate,
  });

  const rawVariantInput =
    (typeof subjectVariant === 'object' ? subjectVariant?.variant : subjectVariant) ??
    row?.subject_variant ??
    row?.subjectVariant ??
    meta.subjectVariant ??
    null;
  const resolvedSubjectVariant = ['a', 'b', 'c'].includes(
    String(rawVariantInput || '').trim().toLowerCase()
  )
    ? String(rawVariantInput).trim().toLowerCase()
    : null;
  const rawSeriesStart =
    seriesStartDate ??
    row?.seriesStartDate ??
    meta.seriesStartDate ??
    meta.start_date ??
    null;
  const formattedKickoffDate = formatSeriesKickoffWindowLabel(
    rawSeriesStart,
    referenceDate || new Date()
  );
  const rawReferredBy = sanitizeDashes(
    String(referredByEmail ?? row?.referredByEmail ?? meta.referredByEmail ?? '')
      .trim()
      .toLowerCase()
  );
  const cleanReferredByEmail =
    rawReferredBy && rawReferredBy.includes('@') ? rawReferredBy : null;

  let subject = '';
  let introLine = '';
  let valueLine = '';
  let primaryCtaLabel = '';
  let primaryActionUrl = liveDemoClickUrl;

  if (effectiveTouch === 'clicked_followup') {
    const directDemoUrl = buildDirectPrefilledDemoUrl(row, org, effPokerTables, token);
    const modeledSavingsNum = Number(
      meta.modeledAnnualSavingsDollars ?? row?.modeledAnnualSavingsDollars ?? 0
    );
    const modeledSavingsPhrase =
      Number.isFinite(modeledSavingsNum) && modeledSavingsNum > 0
        ? `$${Math.round(modeledSavingsNum).toLocaleString('en-US')}/yr in legacy per-table software savings`
        : null;
    primaryActionUrl = directDemoUrl;
    primaryCtaLabel = `Open 24/7 Live Club JAQK Sample Floor For ${org}`;
    subject = sanitizeDashes(
      `Quick follow-up for ${org}${locationLabel ? ` (${locationLabel})` : ''} - direct live floor, 14-day trial & ROI calculator`
    );
    introLine = modeledSavingsPhrase
      ? `I saw someone from ${org} checked out our link and modeled ${modeledSavingsPhrase}, so I wanted to share three direct, zero-login links so your team can explore the live poker floor or review the numbers at your convenience.`
      : `I saw someone from ${org} checked out our link earlier and wanted to share three direct, zero-login links so your team can explore the live poker floor or run the numbers at your convenience.`;
    valueLine = `Each link below opens directly in your browser with ${org} pre-filled and zero login wall:`;
    const clickedClosingLine =
      'If you want me to pre-load your daily tournament blind sheets or cash stakes personally, just reply to this email anytime.';
    const clickedHtml = [
      '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">',
      `<p style="margin:0 0 14px;">Hi ${escapeHtml(org)} Team,</p>`,
      `<p style="margin:0 0 14px;">${escapeHtml(introLine)}</p>`,
      `<p style="margin:0 0 12px;">${escapeHtml(valueLine)}</p>`,
      `<p style="margin:0 0 10px;">1. <a href="${escapeHtml(primaryActionUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">24/7 Live Club JAQK Sample Floor (${escapeHtml(org)})</a></p>`,
      `<p style="margin:0 0 10px;">2. <a href="${escapeHtml(selfServeRegisterUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Start 14-Day Self-Serve Club Trial</a></p>`,
      `<p style="margin:0 0 16px;">3. <a href="${escapeHtml(roiCalculatorUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Personalized Room Software ROI Calculator</a></p>`,
      `<p style="margin:0 0 16px;">${escapeHtml(clickedClosingLine)}</p>`,
      '<p style="margin:0 0 22px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>',
      '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
      `Sent to public organizer contact ${escapeHtml(prospectEmail)}. <a href="${escapeHtml(effectiveUnsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');
    const clickedText = [
      `Hi ${org} Team,`,
      '',
      stripHtmlToPlainText(introLine),
      '',
      stripHtmlToPlainText(valueLine),
      '',
      `1. 24/7 Live Club JAQK Sample Floor (${org}): ${primaryActionUrl}`,
      `2. 14-Day Self-Serve Club Trial: ${selfServeRegisterUrl}`,
      `3. Personalized Room Software ROI Calculator: ${roiCalculatorUrl}`,
      '',
      clickedClosingLine,
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
      '',
      `One-Click Unsubscribe: ${effectiveUnsubUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');
    return {
      subject,
      html: clickedHtml,
      text: clickedText,
      segment,
      primaryActionUrl,
      liveDemoClickUrl: directDemoUrl,
      selfServeRegisterUrl,
      roiCalculatorUrl,
      subjectVariant: null,
    };
  }

  if (effectiveTouch === 'resurrection_60d') {
    primaryActionUrl = floorPreviewUrl;
    primaryCtaLabel = `Open Personalized ${org} Live Floor Preview (Zero Login)`;
    subject = sanitizeDashes(
      `60-day check-in for ${org}${locationLabel ? ` (${locationLabel})` : ''} - updated live floor preview`
    );
    introLine = sanitizeDashes(
      `Checking back in briefly two months after my last note with a freshly updated, zero-login live floor preview pre-configured for ${org}. ${operationalHook}`
    );
    valueLine = sanitizeDashes(
      `You can click through the live waitlist desk, Smart TV tournament clock, and room tools in 30 seconds below, or book a 10-minute setup walkthrough whenever timing makes sense:`
    );
    const resHtml = [
      '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">',
      `<p style="margin:0 0 14px;">Hi ${escapeHtml(org)} Team,</p>`,
      `<p style="margin:0 0 14px;">${escapeHtml(introLine)}</p>`,
      `<p style="margin:0 0 14px;">${escapeHtml(valueLine)}</p>`,
      `<p style="margin:0 0 10px;"><a href="${escapeHtml(floorPreviewUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">${escapeHtml(primaryCtaLabel)}</a></p>`,
      `<p style="margin:0 0 10px;font-size:14px;"><a href="${escapeHtml(setupBookingUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Book 10-Min Setup Call / Free Trial (${escapeHtml(org)})</a></p>`,
      `<p style="margin:0 0 16px;font-size:14px;color:#374151;">Prefer self-serve? <a href="${escapeHtml(selfServeRegisterUrl)}" style="color:#1d4ed8;text-decoration:underline;">Start Self-Serve Club Setup</a></p>`,
      '<p style="margin:0 0 22px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>',
      '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
      `Sent to public organizer contact ${escapeHtml(prospectEmail)}. <a href="${escapeHtml(effectiveUnsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');
    const resText = [
      `Hi ${org} Team,`,
      '',
      stripHtmlToPlainText(introLine),
      '',
      stripHtmlToPlainText(valueLine),
      '',
      `${primaryCtaLabel}: ${floorPreviewUrl}`,
      `Book 10-Min Setup Call / Free Trial: ${setupBookingUrl}`,
      `Start Self-Serve Club Setup: ${selfServeRegisterUrl}`,
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
      '',
      `One-Click Unsubscribe: ${effectiveUnsubUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');
    return {
      subject,
      html: resHtml,
      text: resText,
      segment,
      primaryActionUrl,
      liveDemoClickUrl,
      floorPreviewUrl,
      setupBookingUrl,
      selfServeRegisterUrl,
      roiCalculatorUrl,
      operationalHook,
      subjectVariant: null,
    };
  }

  if (effectiveTouch === 3) {
    primaryActionUrl = liveDemoClickUrl;
    primaryCtaLabel = `Open 24/7 Live Club JAQK Sample Floor For ${org}`;
    subject = sanitizeDashes(
      `Closing the loop for ${org}${locationLabel ? ` (${locationLabel})` : ''} - live floor sample`
    );
    const localActivityClause =
      effDemandCount >= 3
        ? `We currently have ${effDemandCount} local Smarter.Poker players around ${demandAreaLabel} checking room schedules, blind structures, and live waitlists.`
        : `Local players${locationLabel ? ` around ${locationLabel}` : ''} use Smarter.Poker to check daily tournament structures, blind clocks, and live room waitlists before heading out.`;
    introLine = `Sending one brief, zero-pressure final note so I never clutter your inbox at ${org}. ${localActivityClause}`;
    valueLine = `Whenever the timing makes sense, your personalized ${org} live floor preview (waitlist desk, Smart TV tournament clock, and cashier with zero login wall) stays open below, or you can book a 10-minute setup call anytime.`;
  } else if (effectiveTouch === 'post_demo_followup' || effectiveTouch === 'demo_followup') {
    const exploredLabels = formatExploredDemoSurfacesList(
      demoSurfacesExplored ?? row?.demo_surfaces_explored ?? row?.demoSurfacesExplored
    );
    const surfacesPhrase =
      exploredLabels.length === 0
        ? 'live Club JAQK floor'
        : exploredLabels.length === 1
          ? exploredLabels[0]
          : exploredLabels.length === 2
            ? `${exploredLabels[0]} and ${exploredLabels[1]}`
            : `${exploredLabels.slice(0, -1).join(', ')}, and ${exploredLabels[exploredLabels.length - 1]}`;
    const roiSavingsNum = Number(
      meta.roi_annual_savings_dollars ??
        meta.modeledAnnualSavingsDollars ??
        row?.roi_annual_savings_dollars ??
        row?.modeledAnnualSavingsDollars ??
        0
    );
    const roiTablesNum = Math.round(
      Number(meta.roi_tables ?? meta.pokerTables ?? effPokerTables ?? 0) || 0
    );
    const roiSavingsPhrase =
      Number.isFinite(roiSavingsNum) && roiSavingsNum > 0
        ? `$${Math.round(roiSavingsNum).toLocaleString('en-US')}/yr in flat-rate software savings${roiTablesNum > 0 ? ` across ${roiTablesNum} tables` : ''}`
        : null;
    const mirrorUrl = buildJaqkMirrorDestinationUrl(row, org, roiTablesNum || effPokerTables);
    primaryActionUrl = buildTrackedOutreachClickUrl(token, mirrorUrl);
    primaryCtaLabel = `Launch Pre-Filled ${org} Mirror Room Setup`;
    subject = sanitizeDashes(
      roiSavingsPhrase && exploredLabels.length === 0
        ? `Your ${org} ${roiSavingsPhrase} ROI model & 1-click trial setup`
        : `Quick note after your Club JAQK walkthrough - custom ${org} mirror floor`
    );
    if (roiSavingsPhrase && exploredLabels.length > 0) {
      introLine = `I saw someone from ${org} test-driving the ${surfacesPhrase} inside our live Club JAQK sandbox and modeling ${roiSavingsPhrase}, so I wanted to reach out personally in case you had any questions.`;
    } else if (roiSavingsPhrase) {
      introLine = `I saw someone from ${org} modeled ${roiSavingsPhrase} in our Poker Room ROI Calculator and wanted to share your pre-filled live floor preview and 1-click trial setup.`;
    } else {
      introLine = `I saw someone from ${org} test-driving the ${surfacesPhrase} inside our live Club JAQK sandbox and wanted to reach out personally in case you had any questions.`;
    }
    const lineupDetail = [
      effCashStakes ? `${effCashStakes} cash tables` : null,
      effTournament ? `your ${effTournament}` : null,
    ]
      .filter(Boolean)
      .join(' and ');
    valueLine = `Your pre-filled mirror setup link below spins up a private ${org} floor${lineupDetail ? ` ready for ${lineupDetail}` : ''} in one click - or book a quick 10-minute setup call and I will load every blind sheet for you personally.`;
  } else if (segment === 'poker_club') {
    primaryActionUrl = liveDemoClickUrl;
    primaryCtaLabel = `Open Live 24/7 Club JAQK Sample Floor For ${org}`;
    if (effectiveTouch === 1) {
      const subjectDetail = effTournament
        ? `${effTournament} & live waitlist`
        : effCashStakes
          ? `${effCashStakes} waitlist & floor clock`
          : 'live waitlist & floor clock';
      subject = sanitizeDashes(
        `Quick question for ${org}${locationLabel ? ` (${locationLabel})` : ''} - ${subjectDetail}`
      );
      if (effTournament && effCashStakes) {
        introLine = `I noticed ${org}${locationLabel ? ` in ${locationLabel}` : ''} spreads ${effCashStakes} alongside your ${effTournament}${effPokerTables && effPokerTables >= 2 ? ` across ${effPokerTables} tables` : ''}, and built Smarter.Poker so players can check live cash waitlists and tournament blind clocks before driving over.`;
      } else if (effTournament) {
        introLine = `I noticed ${org}${locationLabel ? ` in ${locationLabel}` : ''} runs the ${effTournament}${effPokerTables && effPokerTables >= 2 ? ` (${effPokerTables}-table room)` : ''}, and built Smarter.Poker so players can check live tournament blind clocks and cash waitlists before driving over.`;
      } else if (effCashStakes) {
        introLine = `I noticed ${org}${locationLabel ? ` in ${locationLabel}` : ''} spreads ${effCashStakes}${effPokerTables && effPokerTables >= 2 ? ` across ${effPokerTables} tables` : ''}, and built Smarter.Poker so players can check live cash waitlists and tournament blind clocks before driving over.`;
      } else {
        introLine = `I built Smarter.Poker for independent poker rooms${locationLabel ? ` around ${locationLabel}` : ''} so players can check live cash waitlists and tournament blind clocks before driving over.`;
      }
      if (effDemandCount >= 3) {
        introLine = `${introLine} We already have ${effDemandCount} active Smarter.Poker players and local game-seekers around ${demandAreaLabel} checking nearby schedules and open seats.`;
      }
      valueLine = `Instead of a slide deck, we keep a live 24/7 sample card room running (Club JAQK - 6 active cash games, live waitlist desk, Lobby TV display, tournament clock, and cashier with zero login wall) so your floor team can click every button in 30 seconds.`;
    } else {
      subject = sanitizeDashes(`Following up for ${org} - 1-click live poker floor sample`);
      introLine = `Sending one brief follow-up in case my first note landed during a busy shift at ${org}.`;
      valueLine = `The live 24/7 Club JAQK floor sample (waitlist desk, Smart TV tournament clock, and cashier view) is open below whenever you want to poke around with zero login required.`;
    }
  } else if (segment === 'charity') {
    const rawCharityPrebuilt = String(row?.prebuilt_asset_url || '').trim();
    const normalizedCharityPrebuilt = rawCharityPrebuilt.includes('/start/casino-vendor')
      ? rawCharityPrebuilt.replace('/start/casino-vendor', '/start/charity-poker')
      : rawCharityPrebuilt;
    primaryActionUrl = normalizedCharityPrebuilt
      ? buildTrackedOutreachClickUrl(token, normalizedCharityPrebuilt)
      : buildTrackedOutreachClickUrl(token, `${SITE_ORIGIN}/start/charity-poker`);
    primaryCtaLabel = `Open Your ${org} Charity Poker Gala Clock & Sponsor Kit`;
    if (effectiveTouch === 1) {
      subject = sanitizeDashes(
        `${org}${locationLabel ? ` (${locationLabel})` : ''} - no-cost charity poker gala clock & 501(c)(3) sponsor page`
      );
      introLine = `We put together a zero-cost Charity Poker Night-In-A-Box setup on Smarter.Poker for ${org}${locationLabel ? ` in ${locationLabel}` : ''}.`;
      valueLine = `It gives your gala a 3.5-hour Smart TV blind clock with a live fundraising thermometer, printable QR table cards for instant donor seat draws, and a 501(c)(3) table-sponsor pledge page.`;
    } else {
      subject = sanitizeDashes(`Quick follow-up for ${org} - charity poker TV timer & sponsor page`);
      introLine = `Wanted to share one quick follow-up with the zero-cost Smarter.Poker Charity Gala blind clock and QR sponsor page we prepared for ${org}.`;
      valueLine = `You can open or customize the 3.5-hour gala structure and printable QR table tents in one click below.`;
    }
  } else if (segment === 'series') {
    primaryActionUrl = prebuiltClickUrl;
    primaryCtaLabel = `Open ${org} Series Structure Hub & Live Clock Sample`;
    if (effectiveTouch === 1) {
      subject = sanitizeDashes(
        `${org}${locationLabel ? ` (${locationLabel})` : ''} - live series structure hub & player-demand alerts`
      );
      introLine = `Players on Smarter.Poker track upcoming tournament series schedules${locationLabel ? ` in ${locationLabel}` : ''}, blind structures, and live registration cutoffs from their phones.`;
      valueLine = `We set up a Series Structure Hub preview plus online warmup satellite support on Club Arena for ${org} so players get automatic structure alerts and live multi-table TV clock updates.`;
    } else {
      subject = sanitizeDashes(`Quick follow-up on ${org} - series structure hub & warmup satellites`);
      introLine = `Sharing one quick final note in case your tournament staff wants to preview the live Series Structure Hub and multi-table Smart TV clock for ${org}.`;
      valueLine = `Reply directly with your PDF schedule anytime and our team will load every event structure for you at no cost.`;
    }
  } else if (segment === 'bar_home_campus') {
    const isBarLeague = String(row?.vertical || '').trim().toLowerCase() === 'bar_leagues';
    const defaultStart = isBarLeague ? '/start/bar-league' : '/start/home-game';
    primaryActionUrl = row?.prebuilt_asset_url
      ? prebuiltClickUrl
      : buildTrackedOutreachClickUrl(token, `${SITE_ORIGIN}${defaultStart}`);
    primaryCtaLabel = `Open Your No-Cost Smart TV Blind Clock & Standings Hub`;
    if (effectiveTouch === 1) {
      subject = sanitizeDashes(
        `${org}${locationLabel ? ` (${locationLabel})` : ''} - no-cost Smart TV poker clock, QR standings & rainout backup`
      );
      introLine = `We pre-configured a zero-cost Smarter.Poker organizer hub for ${org}${locationLabel ? ` in ${locationLabel}` : ''}.`;
      if (isBarLeague && effDemandCount >= 3) {
        introLine = `${introLine} We already have ${effDemandCount} active Smarter.Poker players and league-seekers around ${demandAreaLabel} looking for local weekly games.`;
      }
      valueLine = `Run a full-screen Smart TV blind clock, QR table-tent check-ins, automatic season point standings, and a 1-tap online Rainout Rescue backup table whenever bad weather cancels an in-person night.`;
    } else {
      subject = sanitizeDashes(`Quick final check-in for ${org} - Smart TV poker timer & season standings`);
      introLine = `Sending one quick final follow-up with the zero-cost Smart TV blind timer and QR leaderboard link for ${org}.`;
      valueLine = `It takes 30 seconds to test on any TV or phone before your next game night.`;
    }
  } else if (segment === 'creators') {
    primaryActionUrl = row?.prebuilt_asset_url
      ? prebuiltClickUrl
      : buildTrackedOutreachClickUrl(token, `${SITE_ORIGIN}/start/creator`);
    primaryCtaLabel = `Launch Your Private ${org} Viewer Club & Freeroll Kit`;
    if (effectiveTouch === 1) {
      subject = sanitizeDashes(`${org} - private viewer poker home-game & freeroll club on Smarter.Poker`);
      introLine = `I wanted to reach out personally about setting up a private viewer home-game and freeroll club for ${org} on Smarter.Poker Club Arena.`;
      valueLine = `Your community can hop into browser-native Hold'em and PLO viewer tables with zero app-store friction, custom stream overlays, and tracked creator referral rewards.`;
    } else {
      subject = sanitizeDashes(`Quick follow-up for ${org} - private viewer freeroll table`);
      introLine = `Just one quick follow-up in case you want to spin up a private viewer poker night or freeroll for the ${org} community.`;
      valueLine = `Your instant creator club setup link is ready in one click below.`;
    }
  } else {
    primaryActionUrl = liveDemoClickUrl;
    primaryCtaLabel = `Preview Live Digital Waitlist & Multi-Table Clock Suite`;
    if (effectiveTouch === 1) {
      subject = sanitizeDashes(
        `${org}${locationLabel ? ` (${locationLabel})` : ''} - live digital poker waitlist, series demand & multi-table clock`
      );
      if (effTournament || effCashStakes) {
        const casinoLineup = [effCashStakes, effTournament].filter(Boolean).join(' and ');
        introLine = `Poker players${locationLabel ? ` across ${locationLabel}` : ''} check Smarter.Poker for ${org}'s ${casinoLineup}, live cash-game waitlists, and tournament clock displays before visiting the property.`;
      } else {
        introLine = `Poker players${locationLabel ? ` across ${locationLabel}` : ''} check Smarter.Poker for live cash-game waitlists, series schedules, and tournament clock displays before visiting a property.`;
      }
      if (effDemandCount >= 3) {
        introLine = `${introLine} Over ${effDemandCount} Smarter.Poker players around ${demandAreaLabel} actively follow local room schedules and live action.`;
      }
      valueLine = `We keep a 24/7 interactive Club JAQK poker floor sandbox running live (digital waitlist desk, Lobby TV board, iPad table terminal, and multi-table tournament clock) so your poker room leadership can review it in one click with no login required.`;
    } else {
      subject = sanitizeDashes(`Quick follow-up for ${org} poker room - live waitlist & TV clock preview`);
      introLine = `Sharing one brief final follow-up in case your poker room operations team wants to click through our live 24/7 waitlist desk and Lobby TV clock sample.`;
      valueLine = `The interactive floor preview is open below anytime, or reply directly if you would like us to verify your room's public tournament schedule on Smarter.Poker.`;
    }
  }

  if (effectiveTouch === 1 && resolvedSubjectVariant) {
    if (resolvedSubjectVariant === 'a') {
      subject = sanitizeDashes(
        `${org}${locationLabel ? ` (${locationLabel})` : ''} - 24/7 live waitlist desk & Smart TV floor clock sample`
      );
    } else if (resolvedSubjectVariant === 'b') {
      const demandOrTourney = effTournament
        ? `${effTournament} & local player demand`
        : effDemandCount >= 3
          ? `${effDemandCount} local players checking schedules & waitlists`
          : 'tournament schedules & local player demand';
      subject = sanitizeDashes(
        `${org}${locationLabel ? ` (${locationLabel})` : ''} - ${demandOrTourney}`
      );
    } else if (resolvedSubjectVariant === 'c') {
      subject = sanitizeDashes(
        `Quick question for ${org}${locationLabel ? ` (${locationLabel})` : ''}`
      );
    }
  }

  if (effectiveTouch === 1 && formattedKickoffDate) {
    const lowerRest = /^I\b/.test(introLine)
      ? introLine
      : `${introLine.charAt(0).toLowerCase()}${introLine.slice(1)}`;
    introLine = sanitizeDashes(
      `Ahead of your upcoming kickoff on ${formattedKickoffDate}, ${lowerRest}`
    );
  }
  if (effectiveTouch === 1 && cleanReferredByEmail) {
    const lowerRest = /^I\b/.test(introLine)
      ? introLine
      : `${introLine.charAt(0).toLowerCase()}${introLine.slice(1)}`;
    introLine = sanitizeDashes(
      `Following up at ${cleanReferredByEmail}'s suggestion, ${lowerRest}`
    );
  }

  if (
    effectiveTouch === 1 &&
    operationalHook &&
    !introLine.includes('local Smarter.Poker players') &&
    !introLine.includes('active Smarter.Poker players')
  ) {
    introLine = sanitizeDashes(`${operationalHook} ${introLine}`);
  }

  const closingLine =
    effectiveTouch === 3
      ? 'No need to reply if now is not the right time - wishing your floor team and players great action ahead.'
      : 'If you want us to pre-load your blind structure or room schedule, just reply to this email and I will take care of it personally.';

  const html = [
    '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">',
    `<p style="margin:0 0 14px;">Hi ${escapeHtml(org)} Team,</p>`,
    `<p style="margin:0 0 14px;">${escapeHtml(introLine)}</p>`,
    `<p style="margin:0 0 16px;">${escapeHtml(valueLine)}</p>`,
    `<p style="margin:0 0 10px;"><a href="${escapeHtml(primaryActionUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">${escapeHtml(primaryCtaLabel)}</a></p>`,
    `<p style="margin:0 0 10px;font-size:14px;">Zero-Login Personalized Floor Preview: <a href="${escapeHtml(floorPreviewUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Preview ${escapeHtml(org)} Live Floor</a></p>`,
    `<p style="margin:0 0 10px;font-size:14px;">1-Click 10-Min Setup Call / Free Trial: <a href="${escapeHtml(setupBookingUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Book Setup Or Start Free Trial</a></p>`,
    `<p style="margin:0 0 16px;font-size:14px;color:#374151;">Ready to set up your own room directly? <a href="${escapeHtml(selfServeRegisterUrl)}" style="color:#1d4ed8;text-decoration:underline;">Start Self-Serve Club Setup</a></p>`,
    `<p style="margin:0 0 16px;">${escapeHtml(closingLine)}</p>`,
    '<p style="margin:0 0 22px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>',
    '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
    `Sent to public organizer contact ${escapeHtml(prospectEmail)}. <a href="${escapeHtml(effectiveUnsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
    '</p>',
    '</div>',
  ].join('');

  const text = [
    `Hi ${org} Team,`,
    '',
    stripHtmlToPlainText(introLine),
    '',
    stripHtmlToPlainText(valueLine),
    '',
    `${stripHtmlToPlainText(primaryCtaLabel)}: ${primaryActionUrl}`,
    `Zero-Login Personalized Floor Preview (${org}): ${floorPreviewUrl}`,
    `1-Click 10-Min Setup Call / Free Trial: ${setupBookingUrl}`,
    `Start Self-Serve Club Setup: ${selfServeRegisterUrl}`,
    '',
    closingLine,
    '',
    'Best,',
    'Dan',
    'Founder, Smarter.Poker',
    '',
    `One-Click Unsubscribe: ${effectiveUnsubUrl}`,
    FOOTER_POSTAL_LINE,
  ].join('\n');

  return {
    subject,
    html,
    text,
    locale: resolvedLocale,
    segment,
    primaryActionUrl,
    liveDemoClickUrl,
    floorPreviewUrl,
    setupBookingUrl,
    selfServeRegisterUrl,
    roiCalculatorUrl,
    operationalHook,
    subjectVariant: resolvedSubjectVariant,
  };
}

export const buildAutonomousOutreachEmail = buildAutonomousProspectOutreachEmail;
export const buildAutonomousOutreachEmailContent = buildAutonomousProspectOutreachEmail;

export function buildCommanderOwnerProposalEmail({
  organizationName = 'Your Poker Room',
  city = null,
  state = null,
  pokerTables = 10,
  modeledAnnualSavingsDollars = 0,
  recipientEmail = '',
  recipientName = null,
  senderName = null,
  outreachToken = '',
  unsubscribeUrl = null,
} = {}) {
  const org = sanitizeDashes(String(organizationName || 'Your Poker Room').trim() || 'Your Poker Room');
  const cleanCity = city ? sanitizeDashes(String(city).trim()) : null;
  const cleanState = state ? sanitizeDashes(String(state).trim().toUpperCase()) : null;
  const locLabel = [cleanCity, cleanState].filter(Boolean).join(', ');
  const tables = Math.max(1, Math.min(200, Math.round(Number(pokerTables) || 10)));
  const savings = Math.max(0, Math.round(Number(modeledAnnualSavingsDollars) || 0));
  const savingsText = `$${savings.toLocaleString('en-US')}/yr`;
  const token = String(outreachToken || '').trim();
  const rowLike = { city: cleanCity, state: cleanState };

  const demoUrl = buildDirectPrefilledDemoUrl(rowLike, org, tables, token);
  const roiUrl = buildPrefilledRoiCalculatorUrl(rowLike, org, tables, token);
  const trialUrl = buildSelfServeClubRegisterUrl(rowLike, org, token, tables);
  const cleanRecipientEmail = String(recipientEmail || '').trim().toLowerCase();
  const effectiveUnsubUrl =
    unsubscribeUrl ||
    buildGrowthUnsubscribeUrl(
      `email:${cleanRecipientEmail}`,
      cleanRecipientEmail ? `email:${cleanRecipientEmail}` : null
    );
  const greetingName = recipientName
    ? sanitizeDashes(String(recipientName).trim())
    : `${org} Leadership`;
  const preparedByClause = senderName
    ? ` (requested via ${sanitizeDashes(String(senderName).trim())})`
    : '';

  const subject = sanitizeDashes(
    `Custom Club Commander Proposal & ${savingsText} ROI Summary for ${org}${locLabel ? ` (${locLabel})` : ''}`
  );

  const html = [
    '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:600px;margin:0 auto;padding:18px 14px;">',
    `<p style="margin:0 0 14px;">Hi ${escapeHtml(greetingName)},</p>`,
    `<p style="margin:0 0 14px;">Here is the 1-page Club Commander room proposal and software savings model prepared for <strong>${escapeHtml(org)}</strong>${locLabel ? ` (${escapeHtml(locLabel)})` : ''}${escapeHtml(preparedByClause)}.</p>`,
    '<div style="background:#f8fafc;border:1px solid #cbd5e1;padding:14px 16px;margin:0 0 16px;">',
    `<div style="font-size:13px;font-weight:700;color:#1e40af;text-transform:uppercase;letter-spacing:0.5px;">Modeled Annual Software Savings (${tables} Poker Table${tables === 1 ? '' : 's'})</div>`,
    `<div style="font-size:22px;font-weight:800;color:#0369a1;margin:4px 0;">${escapeHtml(savingsText)} in legacy per-table software savings</div>`,
    '<div style="font-size:13px;color:#475569;">Flat-rate Club Commander licensing replaces per-table monthly fees while adding live mobile waitlists, Lobby TV blind clocks, and cashier cage tools.</div>',
    '</div>',
    '<p style="margin:0 0 10px;"><strong>1. 24/7 Live Club JAQK Floor (Zero Login, Staff PIN 1234):</strong><br>',
    `<a href="${escapeHtml(demoUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">Explore Live Floor Sandbox For ${escapeHtml(org)}</a></p>`,
    '<p style="margin:0 0 10px;"><strong>2. Custom Room Software ROI Model:</strong><br>',
    `<a href="${escapeHtml(roiUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Adjust Table Count &amp; Legacy Fee Assumptions</a></p>`,
    '<p style="margin:0 0 16px;"><strong>3. 14-Day Self-Serve Club Trial:</strong><br>',
    `<a href="${escapeHtml(trialUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Provision Your ${escapeHtml(org)} Room Account</a></p>`,
    '<p style="margin:0 0 18px;">Reply directly to this email if you would like our team to pre-load your daily tournament blind sheets and cash-game stakes before your floor walkthrough.</p>',
    '<p style="margin:0 0 22px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>',
    '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
    `Custom Club Commander Room Proposal sent to ${escapeHtml(cleanRecipientEmail)}. <a href="${escapeHtml(effectiveUnsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
    '</p>',
    '</div>',
  ].join('');

  const text = [
    `Hi ${greetingName},`,
    '',
    `Here is the 1-page Club Commander room proposal and software savings model prepared for ${org}${locLabel ? ` (${locLabel})` : ''}${preparedByClause}.`,
    '',
    `Modeled Annual Savings (${tables} Poker Table${tables === 1 ? '' : 's'}): ${savingsText} in legacy per-table software savings`,
    '',
    `1. 24/7 Live Club JAQK Floor (Staff PIN 1234): ${demoUrl}`,
    `2. Custom Room Software ROI Model: ${roiUrl}`,
    `3. 14-Day Self-Serve Club Trial: ${trialUrl}`,
    '',
    'Reply directly to this email if you would like our team to pre-load your daily tournament blind sheets and cash-game stakes.',
    '',
    'Best,',
    'Dan',
    'Founder, Smarter.Poker',
    '',
    `One-Click Unsubscribe: ${effectiveUnsubUrl}`,
    FOOTER_POSTAL_LINE,
  ].join('\n');

  return {
    subject,
    html,
    text,
    demoUrl,
    roiUrl,
    trialUrl,
    unsubscribeUrl: effectiveUnsubUrl,
  };
}

/**
 * A lead the website crawler created. Nobody at that business signed up, so the
 * "finish your setup" recovery and Day 2 / Day 7 nurture emails are untrue for
 * them, and would lift the cold outreach ceiling.
 */
export function isScrapedColdLead(row) {
  return row?.tool_config?.autoScraped === true;
}

/**
 * Opt-out answer for cold outreach only: true (opted out), false (not opted
 * out) or null (could not be read). Callers must not send on null.
 */
export async function readColdOutreachOptOut(supabase, email, phoneE164) {
  const lookups = [
    supabase
      .from('growth_suppressions')
      .select('id')
      // in-list: bounded max 2 contact values (email + E.164 phone)
      .in('normalized_value', [email, phoneE164].filter(Boolean).slice(0, 2))
      .limit(1),
    supabase
      .from('newsletter_subscribers')
      .select('id')
      .eq('email', email)
      .eq('is_active', false)
      .limit(1),
  ];
  let unreadable = false;
  for (const lookup of lookups) {
    try {
      const { data, error } = await lookup;
      if (error || !Array.isArray(data)) unreadable = true;
      else if (data.length > 0) return true;
    } catch {
      unreadable = true;
    }
  }
  return unreadable ? null : false;
}

/**
 * True when this venue was already contacted through another row, or the same
 * business domain holds a claim invitation. null when it cannot be read.
 */
async function hasOutreachHistory(supabase, row, recipientDomain) {
  const domain =
    recipientDomain && !PERSONAL_FREEMAIL_DOMAINS.has(recipientDomain) ? recipientDomain : null;
  const lookups = [];
  if (row.venue_id) lookups.push(['venue_id', row.venue_id]);
  if (domain) lookups.push(['recipient_domain', domain]);
  for (const [column, value] of lookups) {
    try {
      const { data, error } = await supabase
        .from('growth_auto_outreach_queue')
        .select('id, venue_id, touch_count, metadata')
        .eq(column, value)
        .limit(50);
      if (error || !Array.isArray(data)) return null;
      const hit = data.some((other) => other.id !== row.id && Number(other.touch_count || 0) > 0
        && (column === 'venue_id' || Boolean(other.metadata?.claim) || Boolean(row.metadata?.claim)));
      if (hit) return true;
    } catch {
      return null;
    }
  }
  return false;
}

/**
 * 100% Automatic Zero-Human-Intervention Touch-1 & Day-4 Touch-2 Email Dispatch.
 * Enforces Chicago daytime send hours (`09:00-20:00 CT`), deliverability circuit
 * breaker, daily cold-outreach cap,
 * 1-domain/24h corporate pacing, pre-send DNS MX verification + alternate inbox
 * rotation, `growth_suppressions` & `newsletter_subscribers` checks, atomic
 * `'sending'` row claim locks, and max 2 touches ever per email address.
 */
export async function runAutonomousLeadOutreachAndFollowups(
  supabase,
  {
    dryRun = false,
    force = false,
    bypassWindow = false,
    referenceDate = new Date(),
    maxTouch1 = 15,
    maxTouch2 = 8,
    maxTouch3 = 6,
    maxDemoFollowups = 8,
    maxClickedFollowups = 8,
    fetchImpl = globalThis.fetch,
    verifyMxImpl = null,
    verifyMxFn = null,
    // Only a test may pass another answer.
    approval = ownerApproved,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return {
      ok: false,
      error: 'Database Service Unavailable',
      touch1SentCount: 0,
      touch2SentCount: 0,
      touch3SentCount: 0,
      demoFollowupSentCount: 0,
      clickedFollowupSentCount: 0,
    };
  }
  if (process.env.GROWTH_AUTO_OUTREACH_DISABLED === '1') {
    return {
      ok: true,
      pausedByEnv: true,
      touch1SentCount: 0,
      touch2SentCount: 0,
      touch3SentCount: 0,
      demoFollowupSentCount: 0,
      clickedFollowupSentCount: 0,
    };
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();
  const since30mIso = new Date(nowMs - 30 * 60 * 1000).toISOString();
  const since24hIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const since48hIso = new Date(nowMs - 48 * 60 * 60 * 1000).toISOString();
  const since7dIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
  const since30dIso = new Date(nowMs - 30 * 24 * 60 * 60 * 1000).toISOString();
  const since60dIso = new Date(nowMs - 60 * 24 * 60 * 60 * 1000).toISOString();
  const demoCutoffIso = since30mIso;
  const clickedCutoffIso = since24hIso;
  const nextFollowupIso = new Date(nowMs + 4 * 24 * 60 * 60 * 1000).toISOString();
  const nextTouch3Iso = new Date(nowMs + 10 * 24 * 60 * 60 * 1000).toISOString();
  const effectiveBypassWindow = Boolean(force || bypassWindow);

  // Broad outer window (07:00-22:00 CT, or any US outreach timezone currently 09:00-19:59 local)
  // so East Coast 9:15 AM ET (8:15 AM CT) and West Coast 6:30 PM PT (8:30 PM CT) run on time,
  // while every individual row is gated strictly by its own local 09:00-19:59 timezone window (#15b).
  const ctParts = getChicagoCalendarParts(refDate);
  const outerUsWindowOpen =
    (ctParts.hour >= 7 && ctParts.hour < 22) ||
    ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'].some(
      (tz) => {
        const hr = getProspectLocalHour(tz, refDate);
        return hr >= 9 && hr < 20;
      }
    );
  if (!dryRun && !effectiveBypassWindow && !outerUsWindowOpen) {
    return {
      ok: true,
      heldQuietHours: true,
      touch1SentCount: 0,
      touch2SentCount: 0,
      touch3SentCount: 0,
      demoFollowupSentCount: 0,
      clickedFollowupSentCount: 0,
    };
  }

  // An unsubscribe is never undone by a guess. A scanner cannot make one: the
  // link opens a page whose button must be pressed (api/growth/unsubscribe).
  const breaker = await checkGrowthDeliverabilityCircuitBreaker(supabase, {
    referenceDate: refDate,
  });
  if (breaker?.tripped) {
    return {
      ok: true,
      pausedByCircuitBreaker: true,
      circuitBreaker: breaker,
      touch1SentCount: 0,
      touch2SentCount: 0,
      touch3SentCount: 0,
      demoFollowupSentCount: 0,
      clickedFollowupSentCount: 0,
    };
  }

  const baseDailyCap = outreachBaseCap();

  // Venue claim invitations join the same queue, so they share every rule below.
  let claimInvitations = null;
  if (!dryRun) {
    claimInvitations = await queueClaimInvitations(supabase, { now: refDate.getTime() })
      .catch((error) => ({ queued: 0, reason: 'unavailable', error: String(error?.message || error).slice(0, 160) }));
  }

  const selectQueueWithFallback = async (colsPrimary, colsFallback, applyFilters) => {
    try {
      const primaryRes = await applyFilters(
        supabase.from('growth_auto_outreach_queue').select(colsPrimary)
      );
      if (!primaryRes?.error) return primaryRes;
      if (!colsFallback) return { data: [], error: primaryRes.error };
      return await applyFilters(
        supabase.from('growth_auto_outreach_queue').select(colsFallback)
      );
    } catch {
      return { data: [], error: null };
    }
  };

  const t1ColsP15 =
    'id, dedupe_key, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, venue_id, series_id, social_lead_id, captured_lead_id, city, state, prospect_timezone, prebuilt_asset_url, demo_url, outreach_status, touch_count, subject_variant, website_url, alternate_emails, fallback_attempted, mx_verified_at, recipient_domain, metadata';
  const t1ColsP13 =
    'id, dedupe_key, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, venue_id, series_id, social_lead_id, captured_lead_id, city, state, prebuilt_asset_url, demo_url, outreach_status, touch_count, website_url, alternate_emails, fallback_attempted, mx_verified_at, recipient_domain, metadata';
  const t2ColsP15 = `${t1ColsP15}, first_clicked_at, replied_at, next_touch_after`;
  const t2ColsP13 = `${t1ColsP13}, first_clicked_at, replied_at, next_touch_after`;
  const t3ColsP15 = `${t2ColsP15}, demo_launched_at, touch3_sent_at`;
  const demoColsP14 = `${t1ColsP15}, demo_launched_at, demo_followup_sent_at, custom_mirror_requested_at, demo_surfaces_explored, trial_provisioned_at, replied_at, updated_at`;
  const clickedColsP16 = `${t1ColsP15}, human_click_count, first_clicked_at, replied_at, demo_launched_at, clicked_followup_sent_at, trial_provisioned_at, custom_mirror_requested_at`;
  const resurrectionColsP18 = `${t1ColsP15}, touch3_sent_at, replied_at, trial_provisioned_at`;

  const [
    approvedRes,
    invitationRes,
    touch1Res,
    touch2Res,
    touch3Res,
    demoFollowupRes,
    roiFollowupRes,
    resurrection60dRes,
    clickedFollowupRes,
    recentT1Res,
    recentT2Res,
    recentT3Res,
    recentDemoRes,
    recentClickedRes,
    trailing7dRes,
    trailing30dYieldRes,
  ] = await Promise.all([
    // Approved rows are read on their own, or drafts found earlier would hide them.
    selectQueueWithFallback(t1ColsP15, t1ColsP13, (q) =>
      q
        .eq('outreach_status', 'queued')
        .eq('touch_count', 0)
        .not('metadata->ownerApproval', 'is', null)
        .order('created_at', { ascending: true })
        .limit(40)
    ),
    // At most three a day join the queue, behind every cold email found before
    // them. Read on their own, or the oldest 30 rows would hide them for days.
    selectQueueWithFallback(t1ColsP15, t1ColsP13, (q) =>
      q
        .eq('outreach_status', 'queued')
        .eq('touch_count', 0)
        .not('metadata->claim', 'is', null)
        .order('created_at', { ascending: true })
        .limit(10)
    ),
    selectQueueWithFallback(t1ColsP15, t1ColsP13, (q) =>
      q
        .eq('outreach_status', 'queued')
        .eq('touch_count', 0)
        .order('created_at', { ascending: true })
        .limit(Math.max(1, Math.min(40, (Number(maxTouch1) || 15) * 2)))
    ),
    selectQueueWithFallback(t2ColsP15, t2ColsP13, (q) =>
      q
        .eq('outreach_status', 'touch1_sent')
        .eq('touch_count', 1)
        .is('first_clicked_at', null)
        .is('replied_at', null)
        .lte('next_touch_after', nowIso)
        .order('next_touch_after', { ascending: true })
        .limit(Math.max(1, Math.min(30, (Number(maxTouch2) || 8) * 2)))
    ),
    selectQueueWithFallback(
      t3ColsP15,
      t2ColsP13,
      (q) => {
        let next = q
          .eq('outreach_status', 'touch2_sent')
          .eq('touch_count', 2)
          .is('first_clicked_at', null)
          .is('replied_at', null);
        if (typeof next?.lte === 'function') next = next.lte('next_touch_after', nowIso);
        if (typeof next?.order === 'function') {
          next = next.order('next_touch_after', { ascending: true });
        }
        return typeof next?.limit === 'function'
          ? next.limit(Math.max(1, Math.min(20, (Number(maxTouch3) || 6) * 2)))
          : next;
      }
    ),
    selectQueueWithFallback(demoColsP14, t1ColsP13, (q) => {
      let next = q;
      if (typeof next?.not === 'function') next = next.not('demo_launched_at', 'is', null);
      if (typeof next?.is === 'function') {
        next = next.is('demo_followup_sent_at', null).is('custom_mirror_requested_at', null);
      }
      if (typeof next?.lte === 'function') next = next.lte('demo_launched_at', demoCutoffIso);
      if (typeof next?.gte === 'function') next = next.gte('demo_launched_at', since48hIso);
      if (typeof next?.order === 'function') {
        next = next.order('demo_launched_at', { ascending: true });
      }
      return typeof next?.limit === 'function'
        ? next.limit(Math.max(1, Math.min(20, (Number(maxDemoFollowups) || 8) * 2)))
        : next;
    }),
    selectQueueWithFallback(demoColsP14, null, (q) => {
      let next = q;
      if (typeof next?.is === 'function') {
        next = next
          .is('demo_followup_sent_at', null)
          .is('trial_provisioned_at', null)
          .is('replied_at', null);
      }
      if (typeof next?.not === 'function') {
        next = next.not('metadata->>roi_calculated_at', 'is', null);
      }
      if (typeof next?.limit === 'function') next = next.limit(20);
      return next;
    }),
    selectQueueWithFallback(resurrectionColsP18, null, (q) => {
      let next = q;
      if (typeof next?.eq === 'function') next = next.eq('outreach_status', 'touch3_sent');
      if (typeof next?.is === 'function') {
        next = next.is('replied_at', null).is('trial_provisioned_at', null);
      }
      if (typeof next?.lte === 'function') next = next.lte('touch3_sent_at', since60dIso);
      if (typeof next?.order === 'function') {
        next = next.order('touch3_sent_at', { ascending: true });
      }
      return typeof next?.limit === 'function' ? next.limit(15) : next;
    }),
    selectQueueWithFallback(clickedColsP16, t2ColsP13, (q) => {
      let next = q;
      if (typeof next?.eq === 'function') next = next.eq('outreach_status', 'clicked');
      if (typeof next?.gte === 'function') next = next.gte('human_click_count', 1);
      if (typeof next?.is === 'function') {
        next = next.is('demo_launched_at', null).is('replied_at', null);
      }
      if (typeof next?.lte === 'function') next = next.lte('first_clicked_at', clickedCutoffIso);
      if (typeof next?.order === 'function') {
        next = next.order('first_clicked_at', { ascending: true });
      }
      return typeof next?.limit === 'function'
        ? next.limit(Math.max(1, Math.min(25, (Number(maxClickedFollowups) || 8) * 2)))
        : next;
    }),
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, outreach_status, prospect_email, recipient_domain, touch1_sent_at')
        .gte('touch1_sent_at', since24hIso)
        .limit(250)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, outreach_status, prospect_email, recipient_domain, touch2_sent_at')
        .gte('touch2_sent_at', since24hIso)
        .limit(250)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, outreach_status, prospect_email, recipient_domain, touch3_sent_at')
        .gte('touch3_sent_at', since24hIso)
        .limit(150)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, outreach_status, prospect_email, recipient_domain, demo_followup_sent_at')
        .gte('demo_followup_sent_at', since24hIso)
        .limit(150)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, outreach_status, prospect_email, recipient_domain, clicked_followup_sent_at')
        .gte('clicked_followup_sent_at', since24hIso)
        .limit(150)
    ).catch(() => ({ data: [], error: null })),
    selectQueueWithFallback(
      'id, outreach_status, touch1_sent_at, updated_at, subject_variant, human_click_count, demo_launched_at, last_error, metadata',
      'id, outreach_status, touch1_sent_at, updated_at, human_click_count, demo_launched_at',
      (q) => q.gte('touch1_sent_at', since7dIso).limit(500)
    ),
    selectQueueWithFallback(
      'id, vertical, source_type, outreach_status, touch1_sent_at, human_click_count, demo_launched_at, replied_at, trial_provisioned_at',
      'id, vertical, source_type, outreach_status, touch1_sent_at, human_click_count, demo_launched_at',
      (q) => q.gte('touch1_sent_at', since30dIso).limit(400)
    ),
  ]);

  const trailing7dRows = (Array.isArray(trailing7dRes?.data) ? trailing7dRes.data : []).filter(
    (r) => r?.touch1_sent_at != null && String(r.touch1_sent_at) >= since7dIso
  );
  const trailing30dRows = (
    Array.isArray(trailing30dYieldRes?.data) ? trailing30dYieldRes.data : trailing7dRows
  ).filter((r) => r?.touch1_sent_at != null && String(r.touch1_sent_at) >= since30dIso);
  const verticalAllocator = computeVerticalYieldPriority(
    trailing30dRows.length > 0 ? trailing30dRows : trailing7dRows
  );

  const { deliverabilityCircuit, cap: maxDailySends, adaptive } = outreachAllowance(trailing7dRows, nowMs, baseDailyCap);

  const TERMINAL_DEMO_STATUSES = new Set([
    'replied',
    'claimed',
    'converted',
    'bounced',
    'unsubscribed',
    'skipped',
    'sending',
  ]);

  const rawTouch1Candidates = [
    ...new Map(
      [...(approvedRes?.data || []), ...(invitationRes?.data || []), ...(touch1Res?.data || [])].map(
        (row) => [row.id, row]
      )
    ).values(),
  ];
  const approvedTouch1Candidates = rawTouch1Candidates.filter((row) => approval(row, 1));
  const draftsAwaitingApproval = rawTouch1Candidates.length - approvedTouch1Candidates.length;
  const rawTouch2Candidates = (Array.isArray(touch2Res?.data) ? touch2Res.data : []).filter((r) => {
    if (!r || r.outreach_status !== 'touch1_sent' || Number(r.touch_count) !== 1) return false;
    if (r.first_clicked_at || r.replied_at) return false;
    if (r.next_touch_after) {
      const dueMs = Date.parse(String(r.next_touch_after));
      if (Number.isFinite(dueMs) && dueMs > nowMs) return false;
    }
    return true;
  });
  const rawTouch3Candidates = (Array.isArray(touch3Res?.data) ? touch3Res.data : []).filter((r) => {
    if (!r || r.outreach_status !== 'touch2_sent' || Number(r.touch_count) !== 2) return false;
    if (r.first_clicked_at || r.replied_at || r.demo_launched_at || r.touch3_sent_at) return false;
    if (!r.next_touch_after) return false;
    const dueMs = Date.parse(String(r.next_touch_after));
    return Number.isFinite(dueMs) && dueMs <= nowMs;
  });
  const combinedDemoAndRoiPool = [];
  const seenDemoRoiIds = new Set();
  for (const r of [
    ...(Array.isArray(demoFollowupRes?.data) ? demoFollowupRes.data : []),
    ...(Array.isArray(roiFollowupRes?.data) ? roiFollowupRes.data : []),
  ]) {
    if (r?.id && !seenDemoRoiIds.has(r.id)) {
      seenDemoRoiIds.add(r.id);
      combinedDemoAndRoiPool.push(r);
    }
  }
  const rawDemoFollowupCandidates = combinedDemoAndRoiPool.filter((r) => {
    if (!r?.id) return false;
    if (
      r.demo_followup_sent_at ||
      r.custom_mirror_requested_at ||
      r.trial_provisioned_at ||
      r.replied_at
    ) {
      return false;
    }
    const st = String(r.outreach_status || '').trim().toLowerCase();
    if (TERMINAL_DEMO_STATUSES.has(st)) return false;
    const activityIso =
      r.demo_launched_at ||
      r.metadata?.roi_calculated_at ||
      r.metadata?.roiCalculatedAt ||
      null;
    if (!activityIso) return false;
    const activityMs = Date.parse(String(activityIso));
    if (!Number.isFinite(activityMs)) return false;
    const elapsedMs = nowMs - activityMs;
    return elapsedMs >= 30 * 60 * 1000 && elapsedMs <= 48 * 60 * 60 * 1000;
  });

  const rawResurrection60dCandidates = (
    Array.isArray(resurrection60dRes?.data) ? resurrection60dRes.data : []
  ).filter((r) => {
    if (!r?.id) return false;
    const st = String(r.outreach_status || '').trim().toLowerCase();
    if (st !== 'touch3_sent') return false;
    if (r.replied_at || r.trial_provisioned_at || r.metadata?.resurrection_60d_sent_at) {
      return false;
    }
    if (!r.touch3_sent_at) return false;
    const t3Ms = Date.parse(String(r.touch3_sent_at));
    return Number.isFinite(t3Ms) && t3Ms <= nowMs - 60 * 24 * 60 * 60 * 1000;
  });
  const rawClickedFollowupCandidates = (
    Array.isArray(clickedFollowupRes?.data) ? clickedFollowupRes.data : []
  ).filter((r) => {
    if (!r?.id) return false;
    const st = String(r.outreach_status || '').trim().toLowerCase();
    if (st !== 'clicked' || TERMINAL_DEMO_STATUSES.has(st)) return false;
    if (!(Number(r.human_click_count || 0) >= 1)) return false;
    if (r.demo_launched_at || r.replied_at) return false;
    if (
      r.clicked_followup_sent_at ||
      r.trial_provisioned_at ||
      r.custom_mirror_requested_at ||
      r.metadata?.clickedFollowupSentAt
    ) {
      return false;
    }
    if (!r.first_clicked_at) return false;
    const clickedMs = Date.parse(String(r.first_clicked_at));
    return Number.isFinite(clickedMs) && clickedMs <= nowMs - 24 * 60 * 60 * 1000;
  });

  // Filter & sort each batch by prospect-local 09:00-19:59 window, prioritizing 09:00-11:59 prime morning (#15b)
  // and ranking Touch 1 candidates dynamically via computeVerticalYieldPriority (#5d).
  let deferredTimezoneWindowCount = 0;
  const filterAndPrioritizeByProspectClock = (rows, cap, { rankByYield = false } = {}) => {
    const eligibleWithClock = [];
    for (let idx = 0; idx < rows.length; idx += 1) {
      const row = rows[idx];
      const win = isWithinProspectLocalOutreachWindow(row, refDate, {
        bypassWindow: effectiveBypassWindow,
      });
      if (!win.allowed) {
        deferredTimezoneWindowCount += 1;
        continue;
      }
      const yieldScore = rankByYield ? verticalAllocator.scoreCandidate(row) : 0;
      eligibleWithClock.push({ row, isPrimeMorning: win.isPrimeMorning, yieldScore, idx });
    }
    eligibleWithClock.sort((a, b) => {
      const invited = Number(Boolean(b.row.metadata?.claim)) - Number(Boolean(a.row.metadata?.claim));
      if (invited) return invited;
      if (a.isPrimeMorning !== b.isPrimeMorning) return a.isPrimeMorning ? -1 : 1;
      if (rankByYield && b.yieldScore !== a.yieldScore) return b.yieldScore - a.yieldScore;
      return a.idx - b.idx;
    });
    return eligibleWithClock.slice(0, cap).map((entry) => entry.row);
  };

  const touch1Candidates = filterAndPrioritizeByProspectClock(
    approvedTouch1Candidates,
    Math.max(1, Math.min(30, Number(maxTouch1) || 15)),
    { rankByYield: true }
  );
  const touch2Candidates = filterAndPrioritizeByProspectClock(
    rawTouch2Candidates,
    Math.max(1, Math.min(20, Number(maxTouch2) || 8))
  );
  const touch3Candidates = filterAndPrioritizeByProspectClock(
    rawTouch3Candidates,
    Math.max(1, Math.min(6, Number(maxTouch3) || 6))
  );
  const demoFollowupCandidates = filterAndPrioritizeByProspectClock(
    rawDemoFollowupCandidates,
    Math.max(1, Math.min(15, Number(maxDemoFollowups) || 8))
  );
  const clickedFollowupCandidates = filterAndPrioritizeByProspectClock(
    rawClickedFollowupCandidates,
    Math.max(1, Math.min(15, Number(maxClickedFollowups) || 8))
  );
  const resurrection60dCandidates = filterAndPrioritizeByProspectClock(
    rawResurrection60dCandidates,
    5
  );

  const isNonSkippedSentRow = (r) => {
    const st = String(r?.outreach_status || '').trim().toLowerCase();
    return st !== 'skipped' && st !== 'failed';
  };
  const sentTouch1Last24h = (Array.isArray(recentT1Res?.data) ? recentT1Res.data : []).filter(
    (r) => r?.touch1_sent_at && String(r.touch1_sent_at) >= since24hIso && isNonSkippedSentRow(r)
  );
  const sentTouch2Last24h = (Array.isArray(recentT2Res?.data) ? recentT2Res.data : []).filter(
    (r) => r?.touch2_sent_at && String(r.touch2_sent_at) >= since24hIso && isNonSkippedSentRow(r)
  );
  const sentTouch3Last24h = (Array.isArray(recentT3Res?.data) ? recentT3Res.data : []).filter(
    (r) => r?.touch3_sent_at && String(r.touch3_sent_at) >= since24hIso && isNonSkippedSentRow(r)
  );
  const sentDemoFollowupLast24h = (
    Array.isArray(recentDemoRes?.data) ? recentDemoRes.data : []
  ).filter(
    (r) =>
      r?.demo_followup_sent_at &&
      String(r.demo_followup_sent_at) >= since24hIso &&
      isNonSkippedSentRow(r)
  );
  const sentClickedFollowupLast24h = (
    !recentClickedRes?.error && Array.isArray(recentClickedRes?.data) ? recentClickedRes.data : []
  ).filter(
    (r) =>
      r?.clicked_followup_sent_at &&
      String(r.clicked_followup_sent_at) >= since24hIso &&
      isNonSkippedSentRow(r)
  );

  let dailySentCount =
    sentTouch1Last24h.length +
    sentTouch2Last24h.length +
    sentTouch3Last24h.length +
    sentDemoFollowupLast24h.length +
    sentClickedFollowupLast24h.length;
  const recentCorporateDomains = new Set();
  for (const recentRow of [
    ...sentTouch1Last24h,
    ...sentTouch2Last24h,
    ...sentTouch3Last24h,
    ...sentDemoFollowupLast24h,
    ...sentClickedFollowupLast24h,
  ]) {
    const dom = extractRecipientDomainFromRow(
      recentRow?.prospect_email,
      recentRow?.recipient_domain
    );
    if (dom && !PERSONAL_FREEMAIL_DOMAINS.has(dom)) {
      recentCorporateDomains.add(dom);
    }
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      maxDailySends,
      dailySentCount,
      deliverabilityCircuit,
      deferredTimezoneWindowCount,
      touch1QueuedCandidates: touch1Candidates.length,
      touch2DueCandidates: touch2Candidates.length,
      touch3DueCandidates: touch3Candidates.length,
      demoFollowupDueCandidates: demoFollowupCandidates.length,
      clickedFollowupDueCandidates: clickedFollowupCandidates.length,
      touch1SentCount: 0,
      touch2SentCount: 0,
      touch3SentCount: 0,
      demoFollowupSentCount: 0,
      clickedFollowupSentCount: 0,
    };
  }

  if (maxDailySends <= 0) {
    let ownerAlertSent = false;
    if (!dryRun && deliverabilityCircuit.state === 'paused_high_bounce') {
      try {
        const { data: existingAlerts, error: alertReadErr } = await supabase
          .from('notifications')
          .select('id, title, created_at')
          .eq('user_id', OWNER_USER_ID)
          .eq('title', 'Outreach Circuit Breaker Paused (24h Cooldown)')
          .gte('created_at', since24hIso)
          .limit(5);
        const hasRecentAlert =
          !alertReadErr &&
          Array.isArray(existingAlerts) &&
          existingAlerts.some(
            (n) =>
              n?.id &&
              String(n.title || '') === 'Outreach Circuit Breaker Paused (24h Cooldown)' &&
              (!n.created_at || String(n.created_at) >= since24hIso)
          );
        if (!hasRecentAlert) {
          const alertPayload = {
            userId: OWNER_USER_ID,
            type: 'system',
            title: 'Outreach Circuit Breaker Paused (24h Cooldown)',
            body: `Autonomous outreach paused after ${deliverabilityCircuit.bounced7d} bounces across ${deliverabilityCircuit.sent7d} sends (${(
              deliverabilityCircuit.bounceRate * 100
            ).toFixed(1)}%, ${deliverabilityCircuit.bounces24h} in last 24h). Automatic 12h recovery trial resumes once 12h pass since the last bounce.`,
            url: '/admin/growth-leads?tab=outreach',
            tag: `growth-outreach-cb-paused-${nowIso.slice(0, 10)}`,
            data: {
              kind: 'growth_outreach_circuit_breaker_paused',
              sent7d: deliverabilityCircuit.sent7d,
              bounced7d: deliverabilityCircuit.bounced7d,
              bounces24h: deliverabilityCircuit.bounces24h,
              bounceRate: deliverabilityCircuit.bounceRate,
            },
          };
          const notifyRes = await deliverOwnerNotification(supabase, alertPayload);
          ownerAlertSent = Boolean(notifyRes?.ok);
        }
      } catch {
        /* non-blocking circuit breaker owner alert */
      }
    }
    return {
      ok: true,
      claimInvitations,
      dryRun: false,
      pausedByCircuitBreaker: true,
      ownerAlertSent,
      deliverabilityCircuit,
      maxDailySends: 0,
      dailySentCount,
      deferredTimezoneWindowCount,
      touch1SentCount: 0,
      touch2SentCount: 0,
      touch3SentCount: 0,
      demoFollowupSentCount: 0,
      clickedFollowupSentCount: 0,
      resurrection60dSentCount: 0,
    };
  }

  if (dailySentCount >= maxDailySends) {
    return {
      ok: true,
      claimInvitations,
      dryRun: false,
      dailyCapReached: true,
      // A reached limit used to drop this figure, so the reports said nobody was waiting.
      awaitingApprovalCount: draftsAwaitingApproval,
      deliverabilityCircuit,
      maxDailySends,
      dailySentCount,
      deferredTimezoneWindowCount,
      touch1SentCount: 0,
      touch2SentCount: 0,
      touch3SentCount: 0,
      demoFollowupSentCount: 0,
      clickedFollowupSentCount: 0,
    };
  }

  // Batch-load venue tournaments/stakes (#8) and metro player-demand proof (#13) only when candidates carry venue_id or city/state
  const candidateVenueIds = [
    ...new Set(
      [
        ...touch1Candidates,
        ...touch3Candidates,
        ...demoFollowupCandidates,
        ...clickedFollowupCandidates,
      ]
        .map((r) => Number(r?.venue_id))
        .filter((n) => Number.isInteger(n) && n > 0)
    ),
  ].slice(0, 50);
  const candidateDemandLocs = [...touch1Candidates, ...touch3Candidates].filter(
    (r) =>
      (r?.city || r?.state) &&
      ['poker_clubs', 'bar_leagues', 'casino_vendors'].includes(
        String(r?.vertical || 'poker_clubs').trim().toLowerCase()
      )
  );

  const [venuePersonalizationMap, metroDemandMap] = await Promise.all([
    candidateVenueIds.length > 0
      ? loadVenueTournamentAndStakesPersonalization(supabase, candidateVenueIds).catch(
          () => new Map()
        )
      : Promise.resolve(new Map()),
    candidateDemandLocs.length > 0
      ? loadMetroPlayerDemandCounts(supabase, candidateDemandLocs).catch(() => null)
      : Promise.resolve(null),
  ]);

  const mxChecker =
    typeof verifyMxImpl === 'function'
      ? verifyMxImpl
      : typeof verifyMxFn === 'function'
        ? verifyMxFn
        : typeof verifyEmailDomainMxRecords === 'function'
          ? verifyEmailDomainMxRecords
          : null;

  let touch1SentCount = 0;
  let touch2SentCount = 0;
  let touch3SentCount = 0;
  let demoFollowupSentCount = 0;
  let clickedFollowupSentCount = 0;
  let resurrection60dSentCount = 0;
  let skippedSuppressedCount = 0;
  let skippedDisqualifiedCount = 0;
  let skippedMxInvalidCount = 0;
  let pacedDomainDeferredCount = 0;
  let optOutUnreadableCount = 0;
  let awaitingApprovalCount = draftsAwaitingApproval;
  const sentEmails = [];

  const checkPreSendCandidateQuality = (candEmail, row) => {
    if (!candEmail || !row?.id) return false;
    if (!websiteWasProved(row)) return false;
    if (isBlockedSportsMediaOrAffiliateDomain(candEmail)) return false;
    if (row.website_url && isBlockedSportsMediaOrAffiliateDomain(row.website_url)) return false;
    if (row.recipient_domain && isBlockedSportsMediaOrAffiliateDomain(row.recipient_domain)) {
      return false;
    }
    if (!isEligibleScrapedOutreachEmail(candEmail, { sourceMethod: 'mailto' })) return false;
    if (
      !isAttributableOutreachEmail(candEmail, {
        websiteUrl: row.website_url,
        organizationName: [row.organization_name, row.metadata?.hostVenueName]
          .filter(Boolean)
          .join(' '),
        sourceMethod: row.metadata?.extractionMethod,
      })
    ) {
      return false;
    }
    if (
      isSyntheticOrInternalLeadContact({
        email: candEmail,
        displayName: row.prospect_name,
        organizationName: row.organization_name,
      })
    ) {
      return false;
    }
    return true;
  };

  const dispatchBatch = async (rows, touchNumber, expectedStatus) => {
    const isDemoFollowup = touchNumber === 'post_demo_followup';
    const isClickedFollowup = touchNumber === 'clicked_followup';
    const isResurrection60d = touchNumber === 'resurrection_60d';
    const isHighIntentFollowup = isDemoFollowup || isClickedFollowup;
    for (const row of rows) {
      if (dailySentCount >= maxDailySends) break;
      if (isClickedFollowup && !(Number(row?.human_click_count || 0) >= 1)) continue;
      if (!approval(row, touchNumber)) {
        awaitingApprovalCount += 1;
        continue;
      }

      let cleanEmail = String(row?.prospect_email || '').trim().toLowerCase();
      if (
        row?.id &&
        (isDisqualifiedProspectBeforeSend({ ...row, prospect_email: cleanEmail }) ||
          isBlockedSportsMediaOrAffiliateDomain(row.website_url) ||
          isBlockedSportsMediaOrAffiliateDomain(row.recipient_domain))
      ) {
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              outreach_status: 'skipped',
              next_touch_after: null,
              last_error: 'disqualified_presend_quality_gate',
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
        skippedSuppressedCount += 1;
        skippedDisqualifiedCount += 1;
        continue;
      }

      if (!checkPreSendCandidateQuality(cleanEmail, row)) {
        let rotatedQualityAlt = null;
        if (touchNumber === 1 && websiteWasProved(row) && Array.isArray(row?.alternate_emails)) {
          for (const rawAlt of row.alternate_emails.slice(0, 5)) {
            const candAlt = String(rawAlt || '').trim().toLowerCase();
            if (!candAlt || candAlt === cleanEmail) continue;
            if (!checkPreSendCandidateQuality(candAlt, row)) continue;
            if (await isContactSuppressed(supabase, candAlt, null)) continue;
            rotatedQualityAlt = candAlt;
            break;
          }
        }
        if (rotatedQualityAlt) {
          const remainingAlts = (row.alternate_emails || []).filter(
            (e) => String(e || '').trim().toLowerCase() !== rotatedQualityAlt
          );
          const altDom = extractRecipientDomainFromRow(rotatedQualityAlt, null);
          await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update({
                prospect_email: rotatedQualityAlt,
                dedupe_key: `email:${rotatedQualityAlt}`,
                ...(altDom ? { recipient_domain: altDom } : {}),
                alternate_emails: remainingAlts,
                fallback_attempted: true,
                last_error: `presend_quality_rotated_from:${cleanEmail}`.slice(0, 160),
                updated_at: nowIso,
              })
              .eq('id', row.id)
              .select('id')
          ).catch(() => null);
          cleanEmail = rotatedQualityAlt;
        } else {
          if (!isHighIntentFollowup && !isResurrection60d) {
            await Promise.resolve(
              supabase
                .from('growth_auto_outreach_queue')
                .update({
                  outreach_status: 'skipped',
                  next_touch_after: null,
                  last_error: 'disqualified_presend_quality_gate',
                  updated_at: nowIso,
                })
                .eq('id', row?.id)
                .select('id')
            ).catch(() => null);
          }
          skippedSuppressedCount += 1;
          skippedDisqualifiedCount += 1;
          continue;
        }
      }

      let recipientDomain = extractRecipientDomainFromRow(cleanEmail, row.recipient_domain);

      // 1-Domain / 24h Pacer: never double-hit the same corporate domain within 24h
      if (
        (touchNumber === 1 || isHighIntentFollowup) &&
        recipientDomain &&
        !PERSONAL_FREEMAIL_DOMAINS.has(recipientDomain) &&
        recentCorporateDomains.has(recipientDomain)
      ) {
        pacedDomainDeferredCount += 1;
        continue;
      }

      // Pre-send MX verification (with 7-day persistent growth_mx_domain_cache via { adm: supabase }) + 1-step alternate rotation
      let mxVerifiedStamp = row.mx_verified_at || null;
      if (!mxVerifiedStamp && mxChecker) {
        const mxRes = await Promise.resolve(
          mxChecker(cleanEmail, { adm: supabase, fetchImpl })
        ).catch(() => ({
          valid: true,
          reason: 'lookup_skipped',
        }));
        if (mxRes && mxRes.valid === false) {
          let rotatedAlt = null;
          const altList = Array.isArray(row.alternate_emails) ? row.alternate_emails : [];
          for (const rawAlt of altList.slice(0, 5)) {
            const candAlt = String(rawAlt || '').trim().toLowerCase();
            if (
              !candAlt ||
              candAlt === cleanEmail ||
              !isEligibleScrapedOutreachEmail(candAlt, { sourceMethod: 'mailto' })
            ) {
              continue;
            }
            if (await isContactSuppressed(supabase, candAlt, null)) continue;
            const altMx = await Promise.resolve(
              mxChecker(candAlt, { adm: supabase, fetchImpl })
            ).catch(() => ({
              valid: false,
            }));
            if (altMx && altMx.valid !== false) {
              rotatedAlt = candAlt;
              break;
            }
          }

          if (rotatedAlt) {
            const remainingAlts = altList.filter(
              (e) => String(e || '').trim().toLowerCase() !== rotatedAlt
            );
            const altDom = extractRecipientDomainFromRow(rotatedAlt, null);
            const { error: rotErr } = await Promise.resolve(
              supabase
                .from('growth_auto_outreach_queue')
                .update({
                  prospect_email: rotatedAlt,
                  dedupe_key: `email:${rotatedAlt}`,
                  ...(altDom ? { recipient_domain: altDom } : {}),
                  alternate_emails: remainingAlts,
                  fallback_attempted: true,
                  mx_verified_at: nowIso,
                  last_error: `mx_rotated_from:${cleanEmail}`.slice(0, 160),
                  updated_at: nowIso,
                })
                .eq('id', row.id)
                .select('id')
            ).catch((e) => ({ error: e }));

            if (rotErr) {
              await Promise.resolve(
                supabase
                  .from('growth_auto_outreach_queue')
                  .update({
                    outreach_status: 'skipped',
                    next_touch_after: null,
                    last_error: `mx_invalid:${String(mxRes.reason || 'no_mx')}`.slice(0, 160),
                    updated_at: nowIso,
                  })
                  .eq('id', row.id)
                  .select('id')
              ).catch(() => null);
              skippedMxInvalidCount += 1;
              continue;
            }

            cleanEmail = rotatedAlt;
            recipientDomain = altDom;
            mxVerifiedStamp = nowIso;
            if (
              (touchNumber === 1 || isHighIntentFollowup) &&
              recipientDomain &&
              !PERSONAL_FREEMAIL_DOMAINS.has(recipientDomain) &&
              recentCorporateDomains.has(recipientDomain)
            ) {
              pacedDomainDeferredCount += 1;
              continue;
            }
          } else {
            await Promise.resolve(
              supabase
                .from('growth_auto_outreach_queue')
                .update({
                  outreach_status: 'skipped',
                  next_touch_after: null,
                  last_error: `mx_invalid:${String(mxRes.reason || 'no_mx')}`.slice(0, 160),
                  updated_at: nowIso,
                })
                .eq('id', row.id)
                .select('id')
            ).catch(() => null);
            skippedMxInvalidCount += 1;
            continue;
          }
        } else {
          mxVerifiedStamp = nowIso;
        }
      }

      // Check global suppressions & inactive newsletter_subscribers right before sending
      const optOut = await readColdOutreachOptOut(supabase, cleanEmail, row.prospect_phone || null);
      if (optOut === null) {
        // Unreadable is not permission. Leave the row for the next run.
        optOutUnreadableCount += 1;
        continue;
      }
      if (optOut || (await isContactSuppressed(supabase, cleanEmail, row.prospect_phone || null))) {
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({ outreach_status: 'unsubscribed', next_touch_after: null, updated_at: nowIso })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
        skippedSuppressedCount += 1;
        continue;
      }

      // One history per business + Cross-Vertical 30-Day Org Cooldown:
      // a venue already contacted under another address or across another vertical
      // (poker_venues + poker_series + charities) within 30d never gets overlapping cold threads.
      // Somebody the business itself referred us to is the exception.
      if (touchNumber === 1 && row.source_type !== 'inbound_referral') {
        const introduced = await hasOutreachHistory(supabase, row, recipientDomain);
        if (introduced === null) {
          optOutUnreadableCount += 1;
          continue;
        }
        const orgCooldownHit = !introduced
          ? await hasRecentOrganizationOutreachCooldown(supabase, {
              organizationName: row.organization_name,
              state: row.state,
              venueId: row.venue_id,
              excludeQueueId: row.id,
              referenceDate: refDate,
              cooldownDays: 30,
            })
          : false;
        if (introduced || orgCooldownHit) {
          await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update({
                outreach_status: 'skipped',
                next_touch_after: null,
                last_error: orgCooldownHit ? 'org_cooldown_30d' : 'already_contacted',
                updated_at: nowIso,
              })
              .eq('id', row.id)
              .select('id')
          ).catch(() => null);
          skippedSuppressedCount += 1;
          continue;
        }
      }

      // Atomic row claim lock so concurrent cron ticks can never double-send
      if (isResurrection60d) {
        const prevMeta =
          row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
            ? row.metadata
            : {};
        if (prevMeta.resurrection_60d_sent_at) continue;
        const claimRes = await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              metadata: { ...prevMeta, resurrection_60d_sent_at: nowIso },
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .eq('outreach_status', 'touch3_sent')
            .select('id')
        ).catch((e) => ({ data: null, error: e }));
        if (
          claimRes?.error ||
          !Array.isArray(claimRes?.data) ||
          claimRes.data.length === 0
        ) {
          continue;
        }
      } else if (isDemoFollowup) {
        let claimQ = supabase
          .from('growth_auto_outreach_queue')
          .update({ demo_followup_sent_at: nowIso, updated_at: nowIso })
          .eq('id', row.id);
        if (typeof claimQ?.is === 'function') {
          claimQ = claimQ.is('demo_followup_sent_at', null);
        }
        const { data: claimedDemo, error: claimDemoErr } = await Promise.resolve(
          claimQ.select('id')
        ).catch((e) => ({ data: null, error: e }));
        if (claimDemoErr || !Array.isArray(claimedDemo) || claimedDemo.length === 0) {
          continue;
        }
      } else if (isClickedFollowup) {
        const prevMeta =
          row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
            ? row.metadata
            : {};
        let claimQ = supabase
          .from('growth_auto_outreach_queue')
          .update({
            clicked_followup_sent_at: nowIso,
            metadata: { ...prevMeta, clickedFollowupSentAt: nowIso },
            updated_at: nowIso,
          })
          .eq('id', row.id);
        if (typeof claimQ?.is === 'function') {
          claimQ = claimQ.is('clicked_followup_sent_at', null);
        }
        let claimClickedRes = await Promise.resolve(claimQ.select('id')).catch((e) => ({
          data: null,
          error: e,
        }));
        if (claimClickedRes?.error) {
          const fbQ = supabase
            .from('growth_auto_outreach_queue')
            .update({
              metadata: { ...prevMeta, clickedFollowupSentAt: nowIso },
              updated_at: nowIso,
            })
            .eq('id', row.id);
          claimClickedRes = await Promise.resolve(fbQ.select('id')).catch((e) => ({
            data: null,
            error: e,
          }));
        }
        if (
          claimClickedRes?.error ||
          !Array.isArray(claimClickedRes?.data) ||
          claimClickedRes.data.length === 0
        ) {
          continue;
        }
      } else {
        const { data: claimedRows, error: claimErr } = await supabase
          .from('growth_auto_outreach_queue')
          .update({ outreach_status: 'sending', updated_at: nowIso })
          .eq('id', row.id)
          .eq('outreach_status', expectedStatus)
          .select('id');
        if (claimErr || !Array.isArray(claimedRows) || claimedRows.length === 0) {
          continue;
        }
      }

      const venuePers =
        row.venue_id && typeof venuePersonalizationMap?.get === 'function'
          ? venuePersonalizationMap.get(row.venue_id) || null
          : null;
      const localDemand =
        (touchNumber === 1 || touchNumber === 3) &&
        metroDemandMap &&
        typeof metroDemandMap.resolveCount === 'function'
          ? metroDemandMap.resolveCount(row.city, row.state)
          : 0;

      const chosenSubjectVariant =
        touchNumber === 1
          ? row.subject_variant ||
            row?.metadata?.subjectVariant ||
            selectOutreachSubjectVariantBandit(trailing7dRows, `${row.id}:${cleanEmail}`)
          : null;

      const unsubUrl = buildGrowthUnsubscribeUrl(`email:${cleanEmail}`, `email:${cleanEmail}`);
      let content = null;
      if (row.metadata?.claim) {
        const invitation = await prepareClaimInvitation(supabase, { ...row, prospect_email: cleanEmail })
          .catch(() => ({ state: 'later' }));
        if (invitation.state !== 'ready') {
          await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update({
                outreach_status: invitation.state === 'later' ? expectedStatus : 'skipped',
                ...(invitation.state === 'later' ? {} : { next_touch_after: null }),
                last_error: `claim_invitation_${invitation.state}`,
                updated_at: nowIso,
              })
              .eq('id', row.id)
              .eq('outreach_status', 'sending')
              .select('id')
          ).catch(() => null);
          continue;
        }
        content = buildClaimInvitationEmail(
          { ...row, prospect_email: cleanEmail },
          { touchNumber, link: invitation.link, unsubUrl, postalLine: FOOTER_POSTAL_LINE }
        );
      } else {
        content = buildAutonomousProspectOutreachEmail(
          { ...row, prospect_email: cleanEmail },
          {
            touchNumber,
            unsubUrl,
            featuredTournamentLabel:
              row?.metadata?.approvedRenderContext?.featuredTournamentLabel !== undefined
                ? row.metadata.approvedRenderContext.featuredTournamentLabel
                : venuePers?.featuredTournamentLabel || null,
            cashStakesLabel:
              row?.metadata?.approvedRenderContext?.cashStakesLabel !== undefined
                ? row.metadata.approvedRenderContext.cashStakesLabel
                : venuePers?.cashStakesLabel || null,
            pokerTables:
              row?.metadata?.approvedRenderContext?.pokerTables !== undefined
                ? row.metadata.approvedRenderContext.pokerTables
                : venuePers?.pokerTables ?? row?.metadata?.pokerTables ?? null,
            localPlayerDemandCount:
              row?.metadata?.approvedRenderContext?.localPlayerDemandCount !== undefined
                ? row.metadata.approvedRenderContext.localPlayerDemandCount
                : localDemand >= 3
                  ? localDemand
                  : 0,
            demoSurfacesExplored:
              Array.isArray(row?.metadata?.approvedRenderContext?.demoSurfacesExplored)
                ? row.metadata.approvedRenderContext.demoSurfacesExplored
                : row.demo_surfaces_explored || [],
            subjectVariant:
              row?.metadata?.approvedRenderContext?.subjectVariant !== undefined
                ? row.metadata.approvedRenderContext.subjectVariant
                : chosenSubjectVariant,
            referenceDate: refDate,
          }
        );
      }

      // What he read is what leaves. A changed word or a rotated address waits for him.
      if (!approval({ ...row, prospect_email: cleanEmail }, touchNumber, emailFingerprint(content))) {
        awaitingApprovalCount += 1;
        const undo = isDemoFollowup
          ? { demo_followup_sent_at: null }
          : isClickedFollowup
            ? { clicked_followup_sent_at: null, metadata: row.metadata }
            : isResurrection60d
              ? { metadata: row.metadata }
              : { outreach_status: expectedStatus };
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({ ...undo, last_error: 'owner_approval_required', updated_at: nowIso })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
        continue;
      }

      const idempSuffix = isDemoFollowup
        ? 'post-demo'
        : isClickedFollowup
          ? 'clicked-followup'
          : isResurrection60d
            ? 'resurrection-60d'
            : `t${touchNumber}`;
      const mailRes = await sendTransactionalEmail({
        to: cleanEmail,
        subject: content.subject,
        html: content.html,
        text: content.text,
        idempotencyKey: `growth-auto-outreach-${row.id}-${idempSuffix}`,
        ...outreachSender(row.tracking_token),
        headers: {
          'List-Unsubscribe': `<${unsubUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
        fetchImpl,
      });

      if (mailRes?.ok) {
        dailySentCount += 1;
        if (recipientDomain && !PERSONAL_FREEMAIL_DOMAINS.has(recipientDomain)) {
          recentCorporateDomains.add(recipientDomain);
        }

        if (isResurrection60d) {
          resurrection60dSentCount += 1;
          const prevMeta =
            row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
              ? row.metadata
              : {};
          await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update({
                metadata: { ...prevMeta, resurrection_60d_sent_at: nowIso },
                ...(recipientDomain ? { recipient_domain: recipientDomain } : {}),
                ...(mxVerifiedStamp ? { mx_verified_at: mxVerifiedStamp } : {}),
                resend_message_id: mailRes.id || null,
                last_error: null,
                updated_at: nowIso,
              })
              .eq('id', row.id)
              .select('id')
          ).catch(() => null);
          sentEmails.push({
            queueId: row.id,
            email: cleanEmail,
            organizationName: row.organization_name,
            vertical: row.vertical,
            segment: content.segment,
            touch: 'resurrection_60d',
          });
        } else if (isDemoFollowup) {
          demoFollowupSentCount += 1;
          await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update({
                demo_followup_sent_at: nowIso,
                ...(recipientDomain ? { recipient_domain: recipientDomain } : {}),
                ...(mxVerifiedStamp ? { mx_verified_at: mxVerifiedStamp } : {}),
                resend_message_id: mailRes.id || null,
                last_error: null,
                updated_at: nowIso,
              })
              .eq('id', row.id)
              .select('id')
          ).catch(() => null);
          sentEmails.push({
            queueId: row.id,
            email: cleanEmail,
            organizationName: row.organization_name,
            vertical: row.vertical,
            segment: content.segment,
            touch: 'post_demo_followup',
          });
        } else if (isClickedFollowup) {
          clickedFollowupSentCount += 1;
          const prevMeta =
            row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
              ? row.metadata
              : {};
          const nextMeta = { ...prevMeta, clickedFollowupSentAt: nowIso };
          const primaryClickedPatch = {
            clicked_followup_sent_at: nowIso,
            metadata: nextMeta,
            ...(recipientDomain ? { recipient_domain: recipientDomain } : {}),
            ...(mxVerifiedStamp ? { mx_verified_at: mxVerifiedStamp } : {}),
            resend_message_id: mailRes.id || null,
            last_error: null,
            updated_at: nowIso,
          };
          const updClicked = await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update(primaryClickedPatch)
              .eq('id', row.id)
              .select('id')
          ).catch((e) => ({ error: e }));
          if (updClicked?.error) {
            const { clicked_followup_sent_at: _omitCol, ...fallbackClickedPatch } =
              primaryClickedPatch;
            await Promise.resolve(
              supabase
                .from('growth_auto_outreach_queue')
                .update(fallbackClickedPatch)
                .eq('id', row.id)
                .select('id')
            ).catch(() => null);
          }
          sentEmails.push({
            queueId: row.id,
            email: cleanEmail,
            organizationName: row.organization_name,
            vertical: row.vertical,
            segment: content.segment,
            touch: 'clicked_followup',
          });
        } else {
          const nextStatus =
            touchNumber === 1
              ? 'touch1_sent'
              : touchNumber === 2
                ? 'touch2_sent'
                : 'touch3_sent';
          const baseQueuePatch = {
            outreach_status: nextStatus,
            touch_count: touchNumber,
            ...(recipientDomain ? { recipient_domain: recipientDomain } : {}),
            ...(mxVerifiedStamp ? { mx_verified_at: mxVerifiedStamp } : {}),
            ...(touchNumber === 1
              ? { touch1_sent_at: nowIso, next_touch_after: nextFollowupIso }
              : touchNumber === 2
                ? { touch2_sent_at: nowIso, next_touch_after: nextTouch3Iso }
                : { next_touch_after: null }),
            resend_message_id: mailRes.id || null,
            last_error: null,
            updated_at: nowIso,
          };
          const extendedQueuePatch = {
            ...baseQueuePatch,
            ...(touchNumber === 1 && chosenSubjectVariant
              ? { subject_variant: chosenSubjectVariant }
              : {}),
            ...(touchNumber === 3 ? { touch3_sent_at: nowIso } : {}),
          };
          const updPrimary = await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update(extendedQueuePatch)
              .eq('id', row.id)
              .select('id')
          ).catch((e) => ({ error: e }));
          if (updPrimary?.error) {
            await Promise.resolve(
              supabase
                .from('growth_auto_outreach_queue')
                .update(baseQueuePatch)
                .eq('id', row.id)
                .select('id')
            ).catch(() => null);
          }

          if (touchNumber === 1) {
            touch1SentCount += 1;
            sentEmails.push({
              queueId: row.id,
              email: cleanEmail,
              organizationName: row.organization_name,
              vertical: row.vertical,
              segment: content.segment,
              subjectVariant: chosenSubjectVariant,
              touch: 1,
            });
            if (row.social_lead_id) {
              await Promise.resolve(
                supabase
                  .from('growth_social_leads')
                  .update({
                    status: 'messaged',
                    messaged_at: nowIso,
                    auto_contacted_at: nowIso,
                    updated_at: nowIso,
                  })
                  .eq('id', row.social_lead_id)
                  .select('id')
              ).catch(() => null);
            }
            if (row.captured_lead_id) {
              await Promise.resolve(
                supabase
                  .from('growth_captured_leads')
                  .update({ triage_status: 'contacted', updated_at: nowIso })
                  .eq('id', row.captured_lead_id)
                  .eq('triage_status', 'new')
                  .select('id')
              ).catch(() => null);
            }
          } else if (touchNumber === 2) {
            touch2SentCount += 1;
            sentEmails.push({
              queueId: row.id,
              email: cleanEmail,
              organizationName: row.organization_name,
              vertical: row.vertical,
              segment: content.segment,
              touch: 2,
            });
          } else {
            touch3SentCount += 1;
            sentEmails.push({
              queueId: row.id,
              email: cleanEmail,
              organizationName: row.organization_name,
              vertical: row.vertical,
              segment: content.segment,
              touch: 3,
            });
          }
        }
      } else if (isResurrection60d) {
        const prevMeta =
          row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
            ? row.metadata
            : {};
        const { resurrection_60d_sent_at: _clearRes60, ...restMeta } = prevMeta;
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              metadata: restMeta,
              last_error: String(mailRes?.error || 'resend_delivery_failed').slice(0, 180),
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
      } else if (isDemoFollowup) {
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              demo_followup_sent_at: null,
              last_error: String(mailRes?.error || 'resend_delivery_failed').slice(0, 180),
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
      } else if (isClickedFollowup) {
        const prevMeta =
          row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
            ? row.metadata
            : {};
        const { clickedFollowupSentAt: _clearClicked, ...restMeta } = prevMeta;
        const errMsg = String(mailRes?.error || 'resend_delivery_failed').slice(0, 180);
        const revertRes = await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              clicked_followup_sent_at: null,
              metadata: restMeta,
              last_error: errMsg,
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .select('id')
        ).catch((e) => ({ error: e }));
        if (revertRes?.error) {
          await Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .update({
                metadata: restMeta,
                last_error: errMsg,
                updated_at: nowIso,
              })
              .eq('id', row.id)
              .select('id')
          ).catch(() => null);
        }
      } else {
        // Restore previous status if transient API failure, or mark failed
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              outreach_status: expectedStatus,
              last_error: String(mailRes?.error || 'resend_delivery_failed').slice(0, 180),
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
      }
    }
  };

  await dispatchBatch(demoFollowupCandidates, 'post_demo_followup', null);
  await dispatchBatch(clickedFollowupCandidates, 'clicked_followup', 'clicked');
  await dispatchBatch(touch1Candidates, 1, 'queued');
  await dispatchBatch(touch2Candidates, 2, 'touch1_sent');
  await dispatchBatch(touch3Candidates, 3, 'touch2_sent');
  await dispatchBatch(resurrection60dCandidates, 'resurrection_60d', 'touch3_sent');

  return {
    ok: true,
    claimInvitations,
    dryRun: false,
    awaitingApprovalCount,
    maxDailySends,
    adaptiveWarmupCap: adaptive,
    dailySentCount,
    deliverabilityCircuit,
    verticalAllocator: {
      prioritiesByVertical: verticalAllocator.prioritiesByVertical,
      rankedVerticals: verticalAllocator.rankedVerticals,
    },
    deferredTimezoneWindowCount,
    touch1CandidatesCount: touch1Candidates.length,
    touch2CandidatesCount: touch2Candidates.length,
    touch3CandidatesCount: touch3Candidates.length,
    demoFollowupCandidatesCount: demoFollowupCandidates.length,
    clickedFollowupCandidatesCount: clickedFollowupCandidates.length,
    resurrection60dCandidatesCount: resurrection60dCandidates.length,
    touch1SentCount,
    touch2SentCount,
    touch3SentCount,
    demoFollowupSentCount,
    clickedFollowupSentCount,
    resurrection60dSentCount,
    skippedSuppressedCount,
    skippedDisqualifiedCount,
    skippedMxInvalidCount,
    pacedDomainDeferredCount,
    optOutUnreadableCount,
    sentEmails,
  };
}

export const processAutonomousOutreachQueue = runAutonomousLeadOutreachAndFollowups;

export function buildBehavioralDemoFollowupEmail(
  row,
  { exploredSurfaces = null, unsubUrl = null } = {}
) {
  const prospectEmail = String(
    row?.prospect_email || row?.prospectEmail || row?.recipientEmail || ''
  )
    .trim()
    .toLowerCase();
  const org = sanitizeDashes(
    String(
      row?.organization_name ||
        row?.organizationName ||
        row?.prospect_name ||
        row?.prospectName ||
        'Your Poker Room'
    ).trim()
  );
  const token = String(row?.tracking_token || row?.trackingToken || '').trim();
  const meta =
    row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? row.metadata
      : {};
  const rawTables = Number(row?.pokerTables ?? meta.pokerTables ?? row?.table_count ?? 0);
  const effTables = Number.isFinite(rawTables) && rawTables > 0 ? Math.round(rawTables) : null;
  const exploredModules = describeExploredCommanderSurfaces(
    exploredSurfaces ?? row?.demo_surfaces_explored ?? row?.demoSurfacesExplored ?? []
  );
  const modulesPhrase =
    exploredModules.length === 0
      ? 'Club JAQK live floor'
      : exploredModules.length === 1
        ? exploredModules[0]
        : exploredModules.length === 2
          ? `${exploredModules[0]} and ${exploredModules[1]}`
          : `${exploredModules.slice(0, -1).join(', ')}, and ${exploredModules[exploredModules.length - 1]}`;
  const registerUrl = buildSelfServeClubRegisterUrl(row, org, token, effTables);
  const resumeDemoUrl = buildPersonalizedProspectJaqkUrl(row, SITE_ORIGIN);
  const effectiveUnsubUrl =
    unsubUrl && String(unsubUrl).includes('?t=')
      ? unsubUrl
      : buildGrowthUnsubscribeUrl(
          prospectEmail ? `email:${prospectEmail}` : null,
          prospectEmail ? `email:${prospectEmail}` : null
        );
  const subject = sanitizeDashes(
    `Your ${org} Club JAQK walkthrough (${exploredModules.slice(0, 3).join(', ') || 'Live Demo'}) - 1-click 14-day room setup`
  );
  const introLine = sanitizeDashes(
    `I saw someone from ${org} test-driving ${modulesPhrase} inside our 24/7 live Club JAQK sandbox and wanted to share a direct, pre-filled 14-day self-serve room setup link in case your team wants to spin up a private ${org} floor.`
  );
  const valueLine = sanitizeDashes(
    `Your pre-filled 14-day room setup opens directly below with ${org}${row?.city ? ` (${[row.city, row.state].filter(Boolean).join(', ')})` : ''} ready in one click - or reply to this email anytime and I will pre-load your blind structures and cash stakes personally.`
  );
  const html = [
    '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">',
    `<p style="margin:0 0 14px;">Hi ${escapeHtml(org)} Team,</p>`,
    `<p style="margin:0 0 14px;">${escapeHtml(introLine)}</p>`,
    `<p style="margin:0 0 16px;">${escapeHtml(valueLine)}</p>`,
    `<p style="margin:0 0 12px;"><a href="${escapeHtml(registerUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">Start Pre-Filled 14-Day Self-Serve Room Setup For ${escapeHtml(org)}</a></p>`,
    `<p style="margin:0 0 16px;font-size:14px;">Want to keep clicking around the sample room? <a href="${escapeHtml(resumeDemoUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Re-Open Live Club JAQK Sandbox</a></p>`,
    '<p style="margin:0 0 22px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>',
    '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
    `Sent to public organizer contact ${escapeHtml(prospectEmail)}. <a href="${escapeHtml(effectiveUnsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
    '</p>',
    '</div>',
  ].join('');
  const text = sanitizeDashes(
    [
      `Hi ${org} Team,`,
      '',
      introLine,
      '',
      valueLine,
      '',
      `1. Pre-Filled 14-Day Self-Serve Room Setup (${org}): ${registerUrl}`,
      `2. Re-Open Live Club JAQK Sandbox: ${resumeDemoUrl}`,
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
      '',
      `One-Click Unsubscribe: ${effectiveUnsubUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n')
  );
  return {
    subject,
    html,
    text,
    exploredModules,
    registerUrl,
    resumeDemoUrl,
    unsubscribeUrl: effectiveUnsubUrl,
  };
}

/**
 * Automated Behavioral Follow-Up Dispatcher (Phase 22 Item #16):
 * Fires at most ONCE when an outreach prospect explores `>= 3` unique Club JAQK screens,
 * `demo_followup_sent_at IS NULL`, `replied_at IS NULL`, `trial_provisioned_at IS NULL`,
 * `outreach_status` is not `'unsubscribed'` / `'bounced'` / `'converted'`, and the email
 * passes `isAttributableOutreachEmail` + `readColdOutreachOptOut` suppression checks.
 */
export async function maybeDispatchBehavioralDemoFollowup(
  supabase,
  queueRow,
  {
    nowIso = new Date().toISOString(),
    env = process.env,
    fetchImpl = globalThis.fetch,
    approval = ownerApproved,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || !queueRow?.id) {
    return { ok: false, dispatched: false, queuedForPacer: false, reason: 'invalid_input' };
  }
  const exploredModules = describeExploredCommanderSurfaces(
    queueRow.demo_surfaces_explored ?? queueRow.demoSurfacesExplored ?? []
  );
  if (exploredModules.length < 3) {
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      exploredModules,
      reason: 'fewer_than_3_surfaces',
    };
  }
  if (queueRow.demo_followup_sent_at) {
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      exploredModules,
      reason: 'already_sent',
    };
  }
  if (queueRow.replied_at || queueRow.trial_provisioned_at) {
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      exploredModules,
      reason: 'already_engaged_or_converted',
    };
  }
  const statusLower = String(queueRow.outreach_status || '').trim().toLowerCase();
  if (['unsubscribed', 'bounced', 'converted', 'skipped'].includes(statusLower)) {
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      exploredModules,
      reason: `terminal_status_${statusLower}`,
    };
  }

  const cleanEmail = String(queueRow.prospect_email || '').trim().toLowerCase();
  const meta =
    queueRow.metadata && typeof queueRow.metadata === 'object' && !Array.isArray(queueRow.metadata)
      ? queueRow.metadata
      : {};
  if (
    !cleanEmail ||
    !cleanEmail.includes('@') ||
    isSyntheticGrowthRecord({ email: cleanEmail, organization_name: queueRow.organization_name }) ||
    !isAttributableOutreachEmail(cleanEmail, {
      websiteUrl: queueRow.website_url || queueRow.source_url || meta.websiteUrl || '',
      organizationName: queueRow.organization_name || queueRow.prospect_name || '',
      sourceMethod: meta.extractionMethod || 'mailto',
    })
  ) {
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      exploredModules,
      reason: 'email_not_attributable',
    };
  }

  const optOut = await readColdOutreachOptOut(
    supabase,
    cleanEmail,
    queueRow.prospect_phone || null
  );
  if (optOut === null) {
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      exploredModules,
      reason: 'opt_out_unreadable',
    };
  }
  if (
    optOut ||
    (await isContactSuppressed(supabase, cleanEmail, queueRow.prospect_phone || null))
  ) {
    await Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .update({
          outreach_status: 'unsubscribed',
          next_touch_after: null,
          updated_at: nowIso,
        })
        .eq('id', queueRow.id)
        .select('id')
    ).catch(() => null);
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      exploredModules,
      reason: 'suppressed',
    };
  }

  const emailContent = buildBehavioralDemoFollowupEmail(queueRow, {
    exploredSurfaces: queueRow.demo_surfaces_explored,
  });

  if (!resendApiKey(env)) {
    const nextMeta = {
      ...meta,
      behavioralDemoFollowupQueuedAt: meta.behavioralDemoFollowupQueuedAt || nowIso,
      behavioralExploredModules: exploredModules,
    };
    await Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .update({
          next_touch_after: nowIso,
          metadata: nextMeta,
          updated_at: nowIso,
        })
        .eq('id', queueRow.id)
        .select('id')
    ).catch(() => null);
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: true,
      exploredModules,
      registerUrl: emailContent.registerUrl,
      reason: 'queued_for_outreach_pacer',
    };
  }

  if (
    !approval(
      { ...queueRow, prospect_email: cleanEmail },
      'behavioral_demo_followup',
      emailFingerprint(emailContent)
    )
  ) {
    const nextMeta = {
      ...meta,
      behavioralDemoFollowupQueuedAt: meta.behavioralDemoFollowupQueuedAt || nowIso,
      behavioralExploredModules: exploredModules,
    };
    await Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .update({
          metadata: nextMeta,
          last_error: 'owner_approval_required',
          updated_at: nowIso,
        })
        .eq('id', queueRow.id)
        .select('id')
    ).catch(() => null);
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      queuedForApproval: true,
      exploredModules,
      reason: 'owner_approval_required',
    };
  }

  let claimQuery = supabase
    .from('growth_auto_outreach_queue')
    .update({ demo_followup_sent_at: nowIso, updated_at: nowIso })
    .eq('id', queueRow.id);
  if (typeof claimQuery?.is === 'function') {
    claimQuery = claimQuery.is('demo_followup_sent_at', null);
  }
  const claimRes = await Promise.resolve(claimQuery.select('id')).catch((e) => ({
    data: null,
    error: e,
  }));
  if (claimRes?.error || !Array.isArray(claimRes?.data) || claimRes.data.length === 0) {
    return {
      ok: true,
      dispatched: false,
      queuedForPacer: false,
      exploredModules,
      reason: 'already_sent',
    };
  }

  const sender = outreachSender(queueRow.tracking_token, env);
  const resolvedReplyTo = sender.replyTo || 'organizers@smarter.poker';
  const mailRes = await sendTransactionalEmail({
    to: cleanEmail,
    subject: emailContent.subject,
    html: emailContent.html,
    text: emailContent.text,
    from: sender.from || 'Smarter.Poker Organizers <organizers@smarter.poker>',
    replyTo: resolvedReplyTo,
    headers: {
      'Reply-To': resolvedReplyTo,
      'List-Unsubscribe': `<${emailContent.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    idempotencyKey: `growth-behavioral-jaqk-3plus-${queueRow.id}`,
    env,
    ...(typeof fetchImpl === 'function' ? { fetchImpl } : {}),
  });

  if (!mailRes?.ok) {
    await Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .update({
          demo_followup_sent_at: null,
          next_touch_after: nowIso,
          last_error: String(mailRes?.error || 'behavioral_followup_failed').slice(0, 160),
          updated_at: nowIso,
        })
        .eq('id', queueRow.id)
        .select('id')
    ).catch(() => null);
    return {
      ok: false,
      dispatched: false,
      queuedForPacer: true,
      exploredModules,
      registerUrl: emailContent.registerUrl,
      reason: mailRes?.error || 'send_failed',
    };
  }

  await Promise.resolve(
    supabase
      .from('growth_auto_outreach_queue')
      .update({
        demo_followup_sent_at: nowIso,
        resend_message_id: mailRes.id || null,
        last_error: null,
        metadata: {
          ...meta,
          behavioralDemoFollowupSentAt: nowIso,
          behavioralExploredModules: exploredModules,
        },
        updated_at: nowIso,
      })
      .eq('id', queueRow.id)
      .select('id')
  ).catch(() => null);

  return {
    ok: true,
    dispatched: true,
    queuedForPacer: false,
    messageId: mailRes.id || null,
    exploredModules,
    registerUrl: emailContent.registerUrl,
    demoFollowupSentAt: nowIso,
  };
}

export async function dispatchCommanderOwnerProposalPacket({
  organizationName = 'Your Poker Room',
  city = null,
  state = null,
  pokerTables = 10,
  modeledAnnualSavingsDollars = 0,
  recipientEmail = '',
  recipientName = null,
  senderName = null,
  outreachToken = '',
  nowIso = new Date().toISOString(),
  env = process.env,
  fetchImpl = globalThis.fetch,
} = {}) {
  const cleanTo = String(recipientEmail || '').trim().toLowerCase();
  if (!cleanTo || !cleanTo.includes('@')) return { ok: false, error: 'missing_recipient' };
  const proposalContent = buildCommanderOwnerProposalEmail({
    organizationName,
    city,
    state,
    pokerTables,
    modeledAnnualSavingsDollars,
    recipientEmail: cleanTo,
    recipientName,
    senderName,
    outreachToken,
  });
  return sendTransactionalEmail({
    to: cleanTo,
    subject: proposalContent.subject,
    html: proposalContent.html,
    text: proposalContent.text,
    from: 'Smarter.Poker Organizers <organizers@smarter.poker>',
    replyTo: 'organizers@smarter.poker',
    headers: {
      'List-Unsubscribe': `<${proposalContent.unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    idempotencyKey: `commander-owner-proposal-${cleanTo}-${String(organizationName || 'room').slice(0, 40)}-${String(nowIso || '').slice(0, 13)}`,
    env,
    ...(typeof fetchImpl === 'function' ? { fetchImpl } : {}),
  });
}

const AUTOMATED_SCANNER_DETONATION_UA_RE =
  /(?:Proofpoint|Mimecast|Barracuda|SafeLinks|Safe\s*Links|\bATP\b|URLDefense|Symantec|Trend\s*Micro|FireEye|Check\s*Point|IronPort|Sophos|FortiMail|\bCisco\b|Bitdefender)/i;

export function shouldQuarantineAutomatedScannerUnsubscribe({
  method,
  userAgent,
  outreachRow,
  hasExplicitHumanConfirm = false,
  nowMs = Date.now(),
} = {}) {
  const cleanMethod = String(method || '').trim().toUpperCase();
  if (cleanMethod !== 'POST') return false;
  if (hasExplicitHumanConfirm) return false;
  if (!outreachRow || typeof outreachRow !== 'object') return false;
  if (Number(outreachRow.human_click_count || 0) !== 0) return false;

  const ua = String(userAgent || '').trim();
  if (ua && AUTOMATED_SCANNER_DETONATION_UA_RE.test(ua)) {
    return true;
  }

  if (Number(outreachRow.scanner_prefetch_count || 0) > 0) {
    const sentCandidates = [
      outreachRow.touch3_sent_at,
      outreachRow.touch2_sent_at,
      outreachRow.touch1_sent_at,
    ]
      .filter(Boolean)
      .map((ts) => Date.parse(String(ts)))
      .filter((ms) => Number.isFinite(ms));
    for (const sentMs of sentCandidates) {
      const elapsedSinceSendMs = nowMs - sentMs;
      if (elapsedSinceSendMs >= 0 && elapsedSinceSendMs < 45_000) {
        return true;
      }
    }
  }

  return false;
}

const B2B_SMS_TABLE_CODE_RE = /\b(?:HG|CH|BL|PC|CL|CV|CR|OP)-[A-Z0-9-]{4,16}\b/i;
const B2B_NON_INTENT_SMS_KEYWORDS = new Set([
  'STOP',
  'STOPALL',
  'UNSUBSCRIBE',
  'CANCEL',
  'END',
  'QUIT',
  'OPTOUT',
  'START',
  'UNSTOP',
  'YES',
  'HELP',
  'INFO',
  'IN',
  'OUT',
  'JOIN',
]);

export function parseB2BOrganizerSmsKeyword(rawBody) {
  const clean = String(rawBody ?? '').trim();
  if (!clean) return null;
  if (B2B_SMS_TABLE_CODE_RE.test(clean)) return null;

  const leadingToken = (
    clean.replace(/^[^A-Za-z0-9]+/, '').split(/[\s,.:;!?-]+/)[0] || ''
  ).toUpperCase();
  if (!leadingToken || B2B_NON_INTENT_SMS_KEYWORDS.has(leadingToken)) return null;

  if (['DEMO', 'JAQK', 'CLUB', 'COMMANDER', 'ROI'].includes(leadingToken)) {
    const landingUrl =
      leadingToken === 'ROI'
        ? 'https://smarter.poker/club-commander/poker-room-roi-calculator'
        : 'https://smarter.poker/commander/demo';
    return {
      keyword: leadingToken,
      vertical: 'poker_clubs',
      landingUrl,
      replyMessage:
        'Smarter.Poker Club Commander: Explore our 24/7 live Club JAQK poker floor sandbox (Staff PIN 1234): https://smarter.poker/commander/demo | Model your room software savings: https://smarter.poker/club-commander/poker-room-roi-calculator (Reply STOP to opt out)',
    };
  }

  if (['CHARITY', 'GALA'].includes(leadingToken)) {
    return {
      keyword: leadingToken,
      vertical: 'charities',
      landingUrl: 'https://smarter.poker/start/charity-poker',
      replyMessage:
        'Smarter.Poker Charity Poker Night-In-A-Box: Launch your free 501(c)(3) Smart TV blind clock, QR seat draw & table-sponsor page: https://smarter.poker/start/charity-poker (Reply STOP to opt out)',
    };
  }

  if (leadingToken === 'LEAGUE') {
    return {
      keyword: leadingToken,
      vertical: 'bar_leagues',
      landingUrl: 'https://smarter.poker/start/bar-league',
      replyMessage:
        'Smarter.Poker Bar Poker League Hub: Launch your free Smart TV blind timer, QR table check-ins & season point standings: https://smarter.poker/start/bar-league (Reply STOP to opt out)',
    };
  }

  return null;
}

// ============================================================================
// PHASE 18: 7-Day Behavior-Triggered Organizer Activation Autopilot (#5c),
// Stateful Multi-Turn AI Closer (#6a), Unified Cross-Channel Global Suppression (#6b),
// Shared Scheduled Digest Slot Trigger (#6c), & Self-Healing Pipeline Watchdog +
// Weekly Executive Funnel P&L Scorecard (#6d).
// ============================================================================

const ACTIVATION_NON_ORGANIZER_ROLES = new Set([
  'table_player',
  'player',
  'sponsor',
  'online_player',
]);

/**
 * 7-Day Behavior-Triggered Activation Autopilot (`runOrganizerActivationAutopilot`):
 * Strictly for non-cold opted-in organizer leads (`!isScrapedColdLead(lead)`):
 *   1. `+4h` post-signup with NO live clock -> 1-click pre-loaded table quick-start email (`tool_config.activation_4h_sent_at`).
 *   2. `+24h` post-signup WITH clock created (`growth_live_clocks`) -> Lobby TV + Printable QR Table-Tent kit link `/tools/home-game-kit?code=...` (`tool_config.activation_24h_sent_at`).
 *   3. Active/completed session (`recap_sent_at`, `clock.last_recap_at`, or `>= 2` player scans) -> Host-Get-Host referral & Rainout -> Online Club Arena (`?warmup=1`) prompt (`tool_config.activation_viral_sent_at`).
 */
export async function runOrganizerActivationAutopilot(
  supabase,
  {
    dryRun = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    maxPerTick = 12,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, sent4hCount: 0, sent24hCount: 0, sentViralCount: 0 };
  }
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();
  const since14dIso = new Date(nowMs - 14 * 24 * 60 * 60 * 1000).toISOString();

  let organizerRows = [];
  try {
    const { data, error } = await supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, vertical, role_type, email, phone_e164, display_name, organization_name, converted_user_id, triage_status, roster_quarantined_at, recap_sent_at, tool_config, created_at'
      )
      .is('parent_table_code', null)
      .gte('created_at', since14dIso)
      .order('created_at', { ascending: true })
      .limit(60);
    if (!error && Array.isArray(data)) organizerRows = data;
  } catch {
    organizerRows = [];
  }

  const eligibleLeads = organizerRows.filter((lead) => {
    if (!lead?.id || !lead?.table_code || lead.parent_table_code || lead.roster_quarantined_at) {
      return false;
    }
    if (isScrapedColdLead(lead)) return false;
    if (String(lead.vertical || '').trim().toLowerCase() === 'online_players') return false;
    const role = String(lead.role_type || '').trim().toLowerCase();
    if (ACTIVATION_NON_ORGANIZER_ROLES.has(role)) return false;
    if (lead.triage_status === 'suppressed' || lead.tool_config?.triageStatus === 'suppressed') {
      return false;
    }
    if (lead.tool_config?.isSyntheticProbe === true || isSyntheticGrowthRecord(lead)) {
      return false;
    }
    const cleanEmail = String(lead.email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) return false;
    if (
      isSyntheticOrInternalLeadContact({
        email: cleanEmail,
        displayName: lead.display_name,
        organizationName: lead.organization_name,
        userId: lead.converted_user_id,
        ownerUserId: OWNER_USER_ID,
      })
    ) {
      return false;
    }
    return true;
  });

  if (eligibleLeads.length === 0) {
    return { ok: true, dryRun, sent4hCount: 0, sent24hCount: 0, sentViralCount: 0 };
  }

  const tableCodes = [...new Set(eligibleLeads.map((l) => l.table_code).filter(Boolean))].slice(
    0,
    60
  );
  const clockByCode = new Map();
  const playerScansByCode = new Map();

  if (tableCodes.length > 0) {
    const [clocksRes, scansRes] = await Promise.all([
      Promise.resolve(
        supabase
          .from('growth_live_clocks')
          .select('table_code, last_recap_at, created_at')
          // in-list: bounded max 60 organizer table codes in 14d activation window
          .in('table_code', tableCodes)
          .limit(80)
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .select('id, parent_table_code, seat_status')
          // in-list: bounded max 60 organizer parent_table_code values in 14d activation window
          .in('parent_table_code', tableCodes)
          .limit(300)
      ).catch(() => ({ data: [] })),
    ]);

    for (const c of Array.isArray(clocksRes?.data) ? clocksRes.data : []) {
      if (c?.table_code) clockByCode.set(c.table_code, c);
    }
    for (const p of Array.isArray(scansRes?.data) ? scansRes.data : []) {
      const code = p?.parent_table_code;
      if (!code) continue;
      if (String(p.seat_status || '').toLowerCase() === 'declined') continue;
      playerScansByCode.set(code, (playerScansByCode.get(code) || 0) + 1);
    }
  }

  let sent4hCount = 0;
  let sent24hCount = 0;
  let sentViralCount = 0;
  let totalDispatched = 0;

  for (const lead of eligibleLeads) {
    if (totalDispatched >= maxPerTick) break;
    const tc =
      lead.tool_config && typeof lead.tool_config === 'object' && !Array.isArray(lead.tool_config)
        ? lead.tool_config
        : {};
    const createdMs = lead.created_at ? Date.parse(String(lead.created_at)) : NaN;
    const ageMs = Number.isFinite(createdMs) ? nowMs - createdMs : 0;
    const clock = clockByCode.get(lead.table_code) || null;
    const playerScanCount = Number(playerScansByCode.get(lead.table_code) || 0);
    const hasCompletedOrActiveSession =
      Boolean(lead.recap_sent_at) ||
      Boolean(clock?.last_recap_at) ||
      Boolean(tc.standingsUpdatedAt) ||
      playerScanCount >= 2;

    let stage = null;
    if (hasCompletedOrActiveSession && !tc.activation_viral_sent_at) {
      stage = 'viral';
    } else if (clock && ageMs >= 24 * 60 * 60 * 1000 && !tc.activation_24h_sent_at) {
      stage = '24h';
    } else if (!clock && ageMs >= 4 * 60 * 60 * 1000 && !tc.activation_4h_sent_at) {
      stage = '4h';
    }
    if (!stage) continue;

    if (dryRun) {
      if (stage === '4h') sent4hCount += 1;
      else if (stage === '24h') sent24hCount += 1;
      else sentViralCount += 1;
      totalDispatched += 1;
      continue;
    }

    const cleanEmail = String(lead.email || '').trim().toLowerCase();
    if (await isContactSuppressed(supabase, cleanEmail, lead.phone_e164 || null)) {
      continue;
    }

    const orgOrHost = sanitizeDashes(
      lead.organization_name || lead.display_name || `Table ${lead.table_code}`
    );
    const codeEnc = encodeURIComponent(String(lead.table_code));
    const unsubUrl = buildGrowthUnsubscribeUrl(`email:${cleanEmail}`, `email:${cleanEmail}`);

    let subject = '';
    let bodyLead = '';
    let ctaLabel = '';
    let ctaUrl = '';
    let secondaryLine = '';
    let stampKey = '';

    if (stage === '4h') {
      stampKey = 'activation_4h_sent_at';
      ctaUrl = `${SITE_ORIGIN}/tools/home-game-director?code=${codeEnc}`;
      ctaLabel = `Launch Your Pre-Loaded Blind Clock (${lead.table_code})`;
      subject = sanitizeDashes(
        `Your pre-loaded Smarter.Poker table (${lead.table_code}) is ready in 1 click`
      );
      bodyLead = sanitizeDashes(
        `We saved your table code ${lead.table_code} for ${orgOrHost} with pre-loaded blind levels so you can open your full-screen Smart TV timer in one tap with zero extra setup.`
      );
      secondaryLine = sanitizeDashes(
        `Open the link below on any laptop, iPad, or TV browser to test the live blind clock before players arrive.`
      );
    } else if (stage === '24h') {
      stampKey = 'activation_24h_sent_at';
      ctaUrl = `${SITE_ORIGIN}/tools/home-game-kit?code=${codeEnc}`;
      ctaLabel = `Open Lobby TV & Printable QR Table-Tent Kit (${lead.table_code})`;
      subject = sanitizeDashes(
        `Printable QR seat-draw tents & Lobby TV display for ${orgOrHost} (${lead.table_code})`
      );
      bodyLead = sanitizeDashes(
        `Nice work spinning up your live blind clock for ${orgOrHost}! Next, print or display your custom QR Table-Tent kit so players can scan in from their phones for automatic seat balancing and pocket blind alerts.`
      );
      secondaryLine = sanitizeDashes(
        `Your QR Table-Tent & Lobby TV kit is pre-filled with table code ${lead.table_code} below.`
      );
    } else {
      stampKey = 'activation_viral_sent_at';
      ctaUrl = `${SITE_ORIGIN}/hub/club-arena/?warmup=1&auto=1&table=${codeEnc}`;
      ctaLabel = `Open Online Club Arena Rainout & Warmup Table`;
      const hostShareUrl = `${SITE_ORIGIN}/start/home-game?ref=${codeEnc}`;
      subject = sanitizeDashes(
        `Great session at ${orgOrHost} - online warmup backup & Host-Get-Host invite`
      );
      bodyLead = sanitizeDashes(
        `Players checked into ${orgOrHost} (${lead.table_code})! Whenever bad weather cancels an in-person night - or your crew wants a mid-week online satellite - you can spin up a private online Club Arena table in one click.`
      );
      secondaryLine = sanitizeDashes(
        `Know another poker host or league director? Share your Host-Get-Host link (${hostShareUrl}) so their players get the same live Smart TV clock and QR seat draw.`
      );
    }

    const nextTc = { ...tc, [stampKey]: nowIso };
    const { data: claimed, error: claimErr } = await Promise.resolve(
      supabase
        .from('growth_captured_leads')
        .update({ tool_config: nextTc, updated_at: nowIso })
        .eq('id', lead.id)
        .select('id')
    ).catch((e) => ({ data: null, error: e }));
    if (claimErr || !Array.isArray(claimed) || claimed.length === 0) continue;

    const html = [
      '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">',
      `<p style="margin:0 0 14px;">Hi ${escapeHtml(orgOrHost)},</p>`,
      `<p style="margin:0 0 14px;">${escapeHtml(bodyLead)}</p>`,
      `<p style="margin:0 0 14px;">${escapeHtml(secondaryLine)}</p>`,
      `<p style="margin:0 0 18px;"><a href="${escapeHtml(ctaUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">${escapeHtml(ctaLabel)}</a></p>`,
      '<p style="margin:0 0 20px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>',
      '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
      `Organizer game-tool activation note for ${escapeHtml(cleanEmail)}. <a href="${escapeHtml(unsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');
    const text = [
      `Hi ${orgOrHost},`,
      '',
      bodyLead,
      '',
      secondaryLine,
      '',
      `${ctaLabel}: ${ctaUrl}`,
      '',
      'Best,',
      'Dan',
      'Founder, Smarter.Poker',
      '',
      `One-Click Unsubscribe: ${unsubUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');

    const mailRes = await sendTransactionalEmail({
      to: cleanEmail,
      subject,
      html,
      text,
      idempotencyKey: `growth-organizer-activation-${lead.id}-${stage}`,
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      fetchImpl,
    });

    if (mailRes?.ok) {
      totalDispatched += 1;
      if (stage === '4h') sent4hCount += 1;
      else if (stage === '24h') sent24hCount += 1;
      else sentViralCount += 1;
    } else {
      const rollbackTc = { ...tc };
      delete rollbackTc[stampKey];
      await Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .update({ tool_config: rollbackTc, updated_at: nowIso })
          .eq('id', lead.id)
          .select('id')
      ).catch(() => null);
    }
  }

  return {
    ok: true,
    dryRun,
    sent4hCount,
    sent24hCount,
    sentViralCount,
  };
}

const CLOSER_COMPETITOR_OBJECTION_RE =
  /\b(bravo|pokeratlas|poker\s+atlas|tournament\s+director|lynx|already\s+(?:use|using|have|on)|under\s+contract|current\s+(?:system|software))\b/i;
const CLOSER_SMALL_BUDGET_OBJECTION_RE =
  /\b(too\s+small|only\s+[1-4]\s+tables?|small\s+(?:room|club|game|charity)|volunteer|tight\s+budget|no\s+budget|can'?t\s+afford|too\s+expensive|nonprofit\s+budget)\b/i;
const CLOSER_HARDWARE_OBJECTION_RE =
  /\b(hardware|ipads?|tablets?|smart\s*tv|fire\s*(?:tv|stick)|apple\s*tv|roku|chromecast|android|printers?|equipment|kiosks?|install\s+anything)\b/i;
const CLOSER_CALL_OR_ENTERPRISE_RE =
  /\b(call\s+me|give\s+(?:me|us)\s+a\s+call|phone\s+call|hop\s+on\s+a\s+call|zoom|schedule\s+a\s+(?:call|demo|meeting)|custom\s+(?:deal|quote|pricing|enterprise)|multi[- ]?(?:room|location)|enterprise|talk\s+live|my\s+(?:cell|number)\s+is)\b/i;
const CLOSER_TRIAL_READY_RE =
  /\b(sign\s+(?:me|us)\s+up|let'?s\s+(?:try|do\s+it|start|roll|set\s+it\s+up)|ready\s+to\s+(?:try|start|test)|start\s+(?:a\s+|the\s+)?trial|set\s+up\s+(?:our|my)\s+(?:room|club)|pre[- ]?load\s+our\s+schedule)\b/i;
const CLOSER_PRICING_ROI_RE =
  /\b(prices?|pricing|costs?|how\s+much|monthly|fees?|per[- ]?table|subscriptions?|rates?|quotes?|roi|savings)\b/i;

/**
 * Stateful Multi-Turn AI Closer (`classifyAndDraftMultiTurnCloserReply`):
 * Maintains `conversation_history` (last 8 turns `{ role, channel, text, at }`),
 * classifies poker-operator objections (`competitor_bravo_pokeratlas`,
 * `small_room_or_charity_budget`, `hardware_ipad_tv_compatibility`, `pricing_roi`,
 * `call_or_enterprise_request`, `trial_ready`), quotes the room's personalized
 * floor preview, ROI savings, and 1-click setup link, and flags immediate owner
 * alerts whenever a call or custom deal is requested.
 */
export function classifyAndDraftMultiTurnCloserReply({
  text = '',
  subject = '',
  channel = 'email',
  organizationName = '',
  senderName = '',
  referredEmail = '',
  existingHistory = [],
  metadata = {},
  row = null,
  nowIso = new Date().toISOString(),
} = {}) {
  const cleanChannel = channel === 'sms' ? 'sms' : 'email';
  const cleanText = stripQuotedReplyFooter(String(text || '').trim()).slice(0, 1200);
  const combined = `${cleanText}\n${String(subject || '').trim()}`.trim();
  const baseIntent = classifyInboundGrowthReplyIntent(cleanText, subject);

  const priorTurns = (Array.isArray(existingHistory) ? existingHistory : [])
    .filter((t) => t && typeof t === 'object' && typeof t.text === 'string')
    .slice(-8);

  if (baseIntent === 'unsubscribe' || baseIntent === 'auto_reply') {
    const history = [
      ...priorTurns,
      { role: 'prospect', channel: cleanChannel, text: cleanText.slice(0, 600), intent: baseIntent, at: nowIso },
    ].slice(-8);
    return {
      intent: baseIntent,
      baseIntent,
      replyDraft: '',
      smsReplyDraft: '',
      requiresImmediateOwnerAlert: false,
      conversationHistory: history,
    };
  }

  let objectionOrIntent = baseIntent;
  if (baseIntent === 'referral' || referredEmail) {
    objectionOrIntent = 'referral';
  } else if (CLOSER_CALL_OR_ENTERPRISE_RE.test(combined)) {
    objectionOrIntent = 'call_or_enterprise_request';
  } else if (CLOSER_TRIAL_READY_RE.test(combined)) {
    objectionOrIntent = 'trial_ready';
  } else if (CLOSER_COMPETITOR_OBJECTION_RE.test(combined)) {
    objectionOrIntent = 'competitor_bravo_pokeratlas';
  } else if (CLOSER_HARDWARE_OBJECTION_RE.test(combined)) {
    objectionOrIntent = 'hardware_ipad_tv_compatibility';
  } else if (CLOSER_SMALL_BUDGET_OBJECTION_RE.test(combined)) {
    objectionOrIntent = 'small_room_or_charity_budget';
  } else if (CLOSER_PRICING_ROI_RE.test(combined) || baseIntent === 'pricing') {
    objectionOrIntent = 'pricing_roi';
  }

  const org = sanitizeDashes(
    String(organizationName || row?.organization_name || 'your poker room').trim() || 'your poker room'
  );
  const rawSender = sanitizeDashes(String(senderName || '').trim());
  const firstName =
    rawSender && !rawSender.includes('@') && rawSender.toLowerCase() !== org.toLowerCase()
      ? rawSender.split(/\s+/)[0]
      : '';
  const priorProspectTurns = priorTurns.filter((t) => t.role === 'prospect').length;
  const greeting = firstName
    ? `Hi ${firstName},`
    : priorProspectTurns >= 1
      ? 'Thanks for following up -'
      : 'Hi there,';

  const token = String(row?.tracking_token || metadata?.trackingToken || '').trim();
  const tables =
    Math.round(
      Number(
        metadata?.roi_tables ??
          metadata?.pokerTables ??
          row?.metadata?.roi_tables ??
          row?.metadata?.pokerTables ??
          0
      ) || 0
    ) || null;
  const modeledSavings = Math.round(
    Number(
      metadata?.roi_annual_savings_dollars ??
        metadata?.modeledAnnualSavingsDollars ??
        row?.metadata?.roi_annual_savings_dollars ??
        row?.metadata?.modeledAnnualSavingsDollars ??
        0
    ) || 0
  );
  const previewUrl = buildPersonalizedFloorPreviewUrl(row || {}, org, token, tables);
  const setupUrl = buildOneClickSetupBookingUrl(row || {}, org, token, tables);
  const roiUrl = buildPrefilledRoiCalculatorUrl(row || {}, org, tables, token);
  const savingsNote =
    modeledSavings > 0
      ? ` (modeled at $${modeledSavings.toLocaleString('en-US')}/yr in per-table fee savings for ${org})`
      : '';

  let coreParagraph = '';
  let smsBody = '';

  switch (objectionOrIntent) {
    case 'referral': {
      const cleanRef = sanitizeDashes(String(referredEmail || '').trim());
      coreParagraph = `${greeting} appreciate you pointing me to ${cleanRef || 'your poker room manager'}! I will send ${org}'s live floor preview directly there so I never clutter your inbox.`;
      smsBody = `Smarter.Poker: Thanks! Reaching out to ${cleanRef || 'your room manager'} directly with ${org}'s live floor preview. (Reply STOP to opt out)`;
      break;
    }
    case 'competitor_bravo_pokeratlas':
      coreParagraph = `${greeting} completely understand - most rooms we work with ran Bravo or PokerAtlas first. You do not have to rip-and-replace overnight: we import ${org}'s daily tournament blind structures and cash game stakes side-by-side in 24 hours with zero per-table fees${savingsNote}, so your floor staff can test a live mirror room risk-free before switching.`;
      smsBody = `Smarter.Poker: Zero rip-and-replace needed - we import ${org}'s Bravo/PokerAtlas structures into a flat-rate mirror floor to test side-by-side: ${setupUrl} (Reply STOP to opt out)`;
      break;
    case 'small_room_or_charity_budget':
      coreParagraph = `${greeting} built specifically so smaller rooms, leagues, and 501(c)(3) charity events never pay enterprise per-table fees! Our Smart TV blind clock, QR player seat draw, and public schedule/waitlist listing are 100% free forever, and full Club Commander floor software is simple flat-rate monthly whenever ${org} scales.`;
      smsBody = `Smarter.Poker: Our Smart TV blind clock, QR seat draw & schedule listing are 100% free for ${org} (zero per-table fees): ${setupUrl} (Reply STOP to opt out)`;
      break;
    case 'hardware_ipad_tv_compatibility':
      coreParagraph = `${greeting} zero proprietary hardware or local server boxes required! Club Commander runs in any browser on your existing Smart TVs, Fire TV sticks, iPads, Android tablets, and front-desk laptops at ${org} - open the live preview link below on any screen right now to test it.`;
      smsBody = `Smarter.Poker: Zero proprietary hardware needed - works in any browser on existing Smart TVs, Firesticks & iPads. Preview ${org}: ${previewUrl} (Reply STOP to opt out)`;
      break;
    case 'pricing_roi':
      coreParagraph = `${greeting} Smarter.Poker directory listings, mobile waitlist alerts, and Smart TV tournament blind clocks are free, and full Club Commander floor software (waitlist desk, Lobby TV, table iPads, and cashier cage) is flat-rate monthly with zero per-table or per-player fees${savingsNote}. You can adjust ${org}'s exact table count in our ROI calculator (${roiUrl}) or start a 14-day free trial below.`;
      smsBody = `Smarter.Poker: Flat-rate monthly with $0 per-table fees${savingsNote}. Model ${org}'s ROI: ${roiUrl} or start free trial: ${setupUrl} (Reply STOP to opt out)`;
      break;
    case 'call_or_enterprise_request':
      coreParagraph = `${greeting} I just flagged Dan personally so he can reach out right away for your call / custom ${org} walkthrough! You can also grab your preferred 10-minute slot or pre-load ${org}'s room profile directly here: ${setupUrl}`;
      smsBody = `Smarter.Poker: Dan has been paged directly for your ${org} call! Pick a 10-min slot or pre-load your room anytime: ${setupUrl} (Reply STOP to opt out)`;
      break;
    case 'trial_ready':
      coreParagraph = `${greeting} awesome - we are ready to get ${org} live! Tap your 1-click setup link below (${setupUrl}) to activate your 14-day trial, or reply with your tournament PDF / cash game stakes and Dan will pre-load everything for your floor team today.`;
      smsBody = `Smarter.Poker: Let's get ${org} live! Start your pre-filled 14-day trial in 1 click: ${setupUrl} (Reply STOP to opt out)`;
      break;
    default:
      coreParagraph = buildSmartReplyDraftForIntent({
        intent: baseIntent,
        organizationName: org,
        senderName,
        referredEmail,
      });
      smsBody = `Smarter.Poker: Preview ${org}'s live floor (${previewUrl}) or start a 1-click setup/trial (${setupUrl}). Dan has your note! (Reply STOP to opt out)`;
      break;
  }

  const replyDraft =
    objectionOrIntent === 'general_interest' && coreParagraph.includes('Best,\nDan')
      ? sanitizeDashes(
          `${coreParagraph}\n\nPersonalized ${org} Floor Preview: ${previewUrl}\n1-Click Setup / 10-Min Call: ${setupUrl}`
        )
      : sanitizeDashes(
          [
            coreParagraph,
            '',
            `Personalized ${org} Live Floor Preview: ${previewUrl}`,
            `1-Click 10-Min Setup Call / Free Trial: ${setupUrl}`,
            '',
            'Best,',
            'Dan',
            'Founder, Smarter.Poker',
          ].join('\n')
        );

  const requiresImmediateOwnerAlert =
    objectionOrIntent === 'call_or_enterprise_request' || objectionOrIntent === 'trial_ready';

  const conversationHistory = [
    ...priorTurns,
    {
      role: 'prospect',
      channel: cleanChannel,
      text: cleanText.slice(0, 600),
      intent: objectionOrIntent,
      at: nowIso,
    },
    {
      role: 'assistant',
      channel: cleanChannel,
      text: (cleanChannel === 'sms' ? smsBody : replyDraft).slice(0, 900),
      intent: objectionOrIntent,
      at: nowIso,
    },
  ].slice(-8);

  return {
    intent: objectionOrIntent,
    baseIntent,
    replyDraft,
    smsReplyDraft: sanitizeDashes(smsBody).slice(0, 320),
    floorPreviewUrl: previewUrl,
    setupBookingUrl: setupUrl,
    roiCalculatorUrl: roiUrl,
    requiresImmediateOwnerAlert,
    conversationHistory,
  };
}

const DEFAULT_OWNER_SMS_PHONE_E164 = '+17088863172';

/**
 * Unified Cross-Channel Global Suppression (`recordUnifiedGrowthSuppression`):
 * Opting out on ANY channel (One-Click Unsubscribe, Resend bounce/complaint/opt-out
 * reply, or Twilio `STOP`/`UNSUBSCRIBE`) immediately discovers linked email + phone
 * across `growth_auto_outreach_queue` and `growth_captured_leads` and suppresses
 * BOTH across `growth_suppressions`, `growth_auto_outreach_queue`, and
 * `growth_captured_leads` with channel + timestamp audit metadata, while preserving
 * strict owner immunity!
 */
export async function recordUnifiedGrowthSuppression(
  supabase,
  {
    email = null,
    phoneE164 = null,
    handle = null,
    channel = 'unknown',
    reason = 'user_opt_out',
    isBounce = false,
    nowIso = new Date().toISOString(),
    env = process.env,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'db_unavailable', suppressedEmails: [], suppressedPhones: [] };
  }

  const cleanEmail =
    typeof email === 'string' && email.trim().includes('@')
      ? email.trim().toLowerCase()
      : null;
  const cleanPhone =
    typeof phoneE164 === 'string' && phoneE164.trim()
      ? normalizePhoneE164(phoneE164.trim()) || phoneE164.trim()
      : null;
  const cleanHandle =
    typeof handle === 'string' && handle.trim()
      ? handle.trim().toLowerCase().replace(/^@+/, '')
      : null;

  const ownerEmails = new Set(
    [env?.OWNER_ALERT_EMAIL, env?.ALERT_EMAIL_TO]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const ownerPhones = new Set(
    [
      normalizePhoneE164(env?.OWNER_ALERT_PHONE || ''),
      normalizePhoneE164(env?.OWNER_FORWARD_SMS_PHONE || ''),
      normalizePhoneE164(env?.ALERT_SMS_TO || ''),
      DEFAULT_OWNER_SMS_PHONE_E164,
    ].filter(Boolean)
  );

  try {
    const { data: ownerProf } = await supabase
      .from('profiles')
      .select('id, email, phone')
      .eq('id', OWNER_USER_ID)
      .maybeSingle();
    if (ownerProf) {
      if (typeof ownerProf.email === 'string' && ownerProf.email.trim()) {
        ownerEmails.add(ownerProf.email.trim().toLowerCase());
      }
      const normP = normalizePhoneE164(ownerProf.phone || '');
      if (normP) ownerPhones.add(normP);
    }
  } catch {
    /* fail-soft owner profile check */
  }

  if (
    (cleanEmail && (ownerEmails.has(cleanEmail) || isSyntheticDeliverabilityProbeEmail(cleanEmail))) ||
    (cleanPhone && ownerPhones.has(cleanPhone))
  ) {
    return {
      ok: true,
      ownerProtected: Boolean(
        (cleanEmail && ownerEmails.has(cleanEmail)) ||
          (cleanPhone && ownerPhones.has(cleanPhone))
      ),
      suppressedEmails: [],
      suppressedPhones: [],
    };
  }

  const emailsToSuppress = new Set(cleanEmail ? [cleanEmail] : []);
  const phonesToSuppress = new Set(cleanPhone ? [cleanPhone] : []);
  const matchedQueueById = new Map();
  const matchedCapturedById = new Map();

  // Discover cross-channel contacts in growth_auto_outreach_queue & growth_captured_leads
  try {
    if (cleanEmail) {
      const [qByEmail, capByEmail] = await Promise.all([
        Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .select('id, prospect_email, prospect_phone, captured_lead_id, metadata')
            .ilike('prospect_email', exactEmailPattern(cleanEmail))
            .limit(10)
        ).catch(() => ({ data: [] })),
        Promise.resolve(
          supabase
            .from('growth_captured_leads')
            .select('id, email, phone_e164, converted_user_id, tool_config')
            .ilike('email', exactEmailPattern(cleanEmail))
            .limit(10)
        ).catch(() => ({ data: [] })),
      ]);
      for (const q of Array.isArray(qByEmail?.data) ? qByEmail.data : []) {
        if (q?.id) matchedQueueById.set(q.id, q);
      }
      for (const c of Array.isArray(capByEmail?.data) ? capByEmail.data : []) {
        if (c?.id) matchedCapturedById.set(c.id, c);
      }
    }
    if (cleanPhone) {
      const [qByPhone, capByPhone] = await Promise.all([
        Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .select('id, prospect_email, prospect_phone, captured_lead_id, metadata')
            .eq('prospect_phone', cleanPhone)
            .limit(10)
        ).catch(() => ({ data: [] })),
        Promise.resolve(
          supabase
            .from('growth_captured_leads')
            .select('id, email, phone_e164, converted_user_id, tool_config')
            .eq('phone_e164', cleanPhone)
            .limit(10)
        ).catch(() => ({ data: [] })),
      ]);
      for (const q of Array.isArray(qByPhone?.data) ? qByPhone.data : []) {
        if (q?.id) matchedQueueById.set(q.id, q);
      }
      for (const c of Array.isArray(capByPhone?.data) ? capByPhone.data : []) {
        if (c?.id) matchedCapturedById.set(c.id, c);
      }
    }
  } catch {
    /* non-blocking cross-channel lookup */
  }

  for (const c of matchedCapturedById.values()) {
    if (String(c.converted_user_id || '') === String(OWNER_USER_ID)) {
      return {
        ok: true,
        ownerProtected: true,
        suppressedEmails: [],
        suppressedPhones: [],
      };
    }
    const e = typeof c.email === 'string' ? c.email.trim().toLowerCase() : '';
    if (e && e.includes('@') && !ownerEmails.has(e) && !isSyntheticDeliverabilityProbeEmail(e)) {
      emailsToSuppress.add(e);
    }
    const p = normalizePhoneE164(c.phone_e164 || '');
    if (p && !ownerPhones.has(p)) phonesToSuppress.add(p);
  }

  for (const q of matchedQueueById.values()) {
    const e = typeof q.prospect_email === 'string' ? q.prospect_email.trim().toLowerCase() : '';
    if (e && e.includes('@') && !ownerEmails.has(e) && !isSyntheticDeliverabilityProbeEmail(e)) {
      emailsToSuppress.add(e);
    }
    const p = normalizePhoneE164(q.prospect_phone || '');
    if (p && !ownerPhones.has(p)) phonesToSuppress.add(p);
  }

  // Also cross-link any queue rows whose prospect_email was just discovered via SMS phone
  for (const discoveredEmail of emailsToSuppress) {
    if (discoveredEmail === cleanEmail) continue;
    try {
      const { data: extraQ } = await supabase
        .from('growth_auto_outreach_queue')
        .select('id, prospect_email, prospect_phone, captured_lead_id, metadata')
        .ilike('prospect_email', exactEmailPattern(discoveredEmail))
        .limit(10);
      for (const q of Array.isArray(extraQ) ? extraQ : []) {
        if (q?.id && !matchedQueueById.has(q.id)) matchedQueueById.set(q.id, q);
      }
    } catch {
      /* optional cross-email queue match */
    }
  }

  const suppressionRows = [];
  for (const e of emailsToSuppress) {
    if (!ownerEmails.has(e) && !isSyntheticDeliverabilityProbeEmail(e)) {
      suppressionRows.push({
        suppression_type: 'email',
        normalized_value: e,
        reason,
      });
    }
  }
  for (const p of phonesToSuppress) {
    if (!ownerPhones.has(p)) {
      suppressionRows.push({
        suppression_type: 'phone',
        normalized_value: p,
        reason,
      });
    }
  }
  if (cleanHandle) {
    suppressionRows.push({
      suppression_type: 'handle',
      normalized_value: cleanHandle,
      reason,
    });
  }

  for (const supPayload of suppressionRows) {
    await Promise.resolve(
      supabase
        .from('growth_suppressions')
        .upsert(supPayload, { onConflict: 'suppression_type,normalized_value' })
        .select('id')
    ).catch(() => null);
  }

  const auditMeta = {
    channel: String(channel || 'unknown'),
    reason: String(reason || 'user_opt_out'),
    suppressedAt: nowIso,
    suppressedEmails: [...emailsToSuppress],
    suppressedPhones: [...phonesToSuppress],
  };

  if (!isBounce) {
    for (const q of matchedQueueById.values()) {
      const prevMeta =
        q.metadata && typeof q.metadata === 'object' && !Array.isArray(q.metadata)
          ? q.metadata
          : {};
      await Promise.resolve(
        supabase
          .from('growth_auto_outreach_queue')
          .update({
            outreach_status: 'unsubscribed',
            next_touch_after: null,
            metadata: { ...prevMeta, suppressionAudit: auditMeta },
            updated_at: nowIso,
          })
          .eq('id', q.id)
          .select('id')
      ).catch(() => null);
    }

    for (const c of matchedCapturedById.values()) {
      const prevTc =
        c.tool_config && typeof c.tool_config === 'object' && !Array.isArray(c.tool_config)
          ? c.tool_config
          : {};
      await Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .update({
            triage_status: 'suppressed',
            tool_config: {
              ...prevTc,
              triageStatus: 'suppressed',
              suppressionAudit: auditMeta,
            },
            updated_at: nowIso,
          })
          .eq('id', c.id)
          .select('id')
      ).catch(() => null);
    }
  }

  return {
    ok: true,
    ownerProtected: false,
    suppressedEmails: [...emailsToSuppress],
    suppressedPhones: [...phonesToSuppress],
    queueUpdatedCount: matchedQueueById.size,
    capturedUpdatedCount: matchedCapturedById.size,
    audit: auditMeta,
  };
}

/**
 * Allows `growth-events` (running at `:14`/`:44`, ahead of `:26`) to trigger the
 * scheduled `8 AM / 12 PM / 5 PM CT` Owner Lead Digest slot using the exact same
 * durable `digestSlotKey` deduplication on `notifications` so each slot fires at most ONCE!
 */
export async function maybeTriggerScheduledOwnerDigestFromEvents(
  supabase,
  {
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
    autonomousOutreach = null,
    force = false,
    dryRun = false,
  } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const digestSlot = getScheduledOwnerLeadDigestSlotCt(refDate);
  if (!force && (!digestSlot.allowed || !digestSlot.slotKey)) {
    return {
      ok: true,
      triggered: false,
      digestSent: false,
      newInboundCount: 0,
      newScrapedContactsCount: 0,
      scheduledDigestHoursCt: OWNER_LEAD_DIGEST_HOURS_CT,
      chicagoHour: digestSlot.hour,
      reason: 'outside_scheduled_digest_window',
    };
  }
  const effectiveSlotKey =
    digestSlot.slotKey || `${digestSlot.isoDate}-manual-h${String(digestSlot.hour).padStart(2, '0')}`;
  if (!force && !dryRun && (await hasOwnerLeadDigestFiredForSlot(supabase, effectiveSlotKey))) {
    return {
      ok: true,
      triggered: false,
      digestSent: false,
      digestSlotKey: effectiveSlotKey,
      newInboundCount: 0,
      newScrapedContactsCount: 0,
      reason: 'already_sent_for_digest_window',
    };
  }

  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();
  const since48hIso = new Date(nowMs - 48 * 60 * 60 * 1000).toISOString();
  const since24hIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const ownerContact = await resolveOwnerAlertContact(supabase);

  const [
    socialRecentRes,
    capturedUndigestedRes,
    exactSocial24hRes,
    exactCaptured24hRes,
    exactScraped24hRes,
  ] = await Promise.all([
    Promise.resolve(
      supabase
        .from('growth_social_leads')
        .select(
          'id, ref_code, vertical, platform, author_handle, post_url, whale_score, quote_problem, quote_wish, prebuilt_asset_path, admin_notes, status, hourly_digest_included_at'
        )
        .neq('status', 'suppressed')
        .neq('platform', 'app_store')
        .neq('platform', 'google_play')
        .is('hourly_digest_included_at', null)
        .gte('created_at', since48hIso)
        .order('whale_score', { ascending: false })
        .limit(60)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('growth_captured_leads')
        .select(
          'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, dealer_referral_code, converted_user_id, triage_status, utm_source, tool_config'
        )
        .is('parent_table_code', null)
        .is('tool_config->>hourlyDigestIncludedAt', null)
        .gte('created_at', since48hIso)
        .order('created_at', { ascending: false })
        .limit(60)
    ).catch(() => ({ data: [], error: null })),
    Promise.resolve(
      supabase
        .from('growth_social_leads')
        .select('id', { count: 'exact', head: true })
        .neq('status', 'suppressed')
        .neq('platform', 'app_store')
        .neq('platform', 'google_play')
        .is('hourly_digest_included_at', null)
        .gte('created_at', since24hIso)
    ).catch(() => ({ count: 0, error: null })),
    Promise.resolve(
      supabase
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .is('parent_table_code', null)
        .neq('triage_status', 'suppressed')
        .is('tool_config->>hourlyDigestIncludedAt', null)
        .gte('created_at', since24hIso)
    ).catch(() => ({ count: 0, error: null })),
    Promise.resolve(
      supabase
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .is('parent_table_code', null)
        .neq('triage_status', 'suppressed')
        .eq('utm_source', 'autonomous_scraper')
        .is('tool_config->>hourlyDigestIncludedAt', null)
        .gte('created_at', since24hIso)
    ).catch(() => ({ count: 0, error: null })),
  ]);

  const undigestedSocial = (
    !socialRecentRes?.error && Array.isArray(socialRecentRes?.data) ? socialRecentRes.data : []
  )
    .filter((r) => !isSocialLeadFilteredFromOwnerAlert(r))
    .map((r) => ({ raw: r, projected: projectSocialLeadRow(r) }))
    .filter(
      ({ raw, projected }) =>
        !projected.hourly_digest_included_at &&
        isSocialLeadEligibleForDigestOrPlaybook(projected, raw, nowMs)
    )
    .slice(0, 30);

  const allUndigestedCaptured = (
    !capturedUndigestedRes?.error && Array.isArray(capturedUndigestedRes?.data)
      ? capturedUndigestedRes.data
      : []
  )
    .filter((r) => !isCapturedLeadFilteredFromOwnerAlert(r, ownerContact))
    .map((r) => ({ raw: r, projected: projectCapturedLeadRow(r) }))
    .filter(
      ({ raw, projected }) =>
        !projected.hourly_digest_included_at &&
        isCapturedLeadEligibleForDigestOrPlaybook(projected, raw, nowMs)
    )
    .sort((a, b) => Number(b.projected.whale_score || 0) - Number(a.projected.whale_score || 0));

  const undigestedInboundHuman = allUndigestedCaptured.filter(
    ({ raw }) => !isAutonomousScraperCapturedRow(raw)
  );
  const jaqkDemoHandraisersCount = undigestedInboundHuman.filter(
    ({ raw, projected }) =>
      String(raw?.utm_source || projected?.utm_source || '').trim().toLowerCase() ===
        'jaqk_in_demo_clone' || Boolean(raw?.tool_config?.jaqkDemoHandraiserAt)
  ).length;
  const undigestedScrapedContacts = allUndigestedCaptured.filter(({ raw }) =>
    isAutonomousScraperCapturedRow(raw)
  );
  const topEventsDigestRoom =
    undigestedInboundHuman[0]?.projected || undigestedScrapedContacts[0]?.projected || null;
  const topProspectOrganization = topEventsDigestRoom
    ? sanitizeDashes(
        topEventsDigestRoom.organization_name ||
          topEventsDigestRoom.matched_venue_name ||
          topEventsDigestRoom.display_name ||
          topEventsDigestRoom.table_code ||
          'Top Prospect'
      )
    : null;
  const topProspectJaqkDemoUrl = topEventsDigestRoom
    ? buildPersonalizedProspectJaqkUrl(topEventsDigestRoom, SITE_ORIGIN)
    : null;

  const newScrapedContactsCount =
    undigestedScrapedContacts.length > 0
      ? Math.max(
          undigestedScrapedContacts.length,
          !exactScraped24hRes?.error ? Number(exactScraped24hRes?.count || 0) : 0
        )
      : 0;
  const rawExactCaptured24h = !exactCaptured24hRes?.error
    ? Number(exactCaptured24hRes?.count || 0)
    : 0;
  const newInboundCount =
    undigestedInboundHuman.length > 0
      ? Math.max(
          undigestedInboundHuman.length,
          rawExactCaptured24h >= newScrapedContactsCount
            ? rawExactCaptured24h - newScrapedContactsCount
            : undigestedInboundHuman.length
        )
      : 0;
  const trueCapturedCount = newInboundCount + newScrapedContactsCount;
  const trueSocialCount =
    undigestedSocial.length > 0
      ? Math.max(
          undigestedSocial.length,
          !exactSocial24hRes?.error ? Number(exactSocial24hRes?.count || 0) : 0
        )
      : 0;
  const totalUndigested = trueCapturedCount + trueSocialCount;
  if (totalUndigested === 0) {
    return {
      ok: true,
      triggered: false,
      digestSent: false,
      digestSlotKey: effectiveSlotKey,
      newInboundCount: 0,
      newScrapedContactsCount: 0,
      inboundHumanCount: 0,
      scrapedContactCount: 0,
      undigestedCapturedCount: 0,
      undigestedSocialCount: 0,
      reason: 'zero_new_leads',
    };
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      triggered: false,
      digestSent: false,
      digestSlotKey: effectiveSlotKey,
      newInboundCount,
      newScrapedContactsCount,
      inboundHumanCount: newInboundCount,
      scrapedContactCount: newScrapedContactsCount,
      undigestedCapturedCount: trueCapturedCount,
      undigestedSocialCount: trueSocialCount,
      scheduledDigestHoursCt: OWNER_LEAD_DIGEST_HOURS_CT,
      reason: 'dry_run',
    };
  }

  const emailedInbound = undigestedInboundHuman.slice(0, 15);
  const emailedScraped = undigestedScrapedContacts.slice(0, 15);
  const emailedCaptured = [...emailedInbound, ...emailedScraped];
  const emailedSocial = undigestedSocial.slice(0, 15);
  const autonomousScorecard = await summarizeAutonomousOutreachWindow(supabase, {
    sinceIso: since24hIso,
    referenceDate: refDate,
  }).catch(() => ({
    sinceIso: since24hIso,
    websitesCrawled: 0,
    emailsExtracted: 0,
    autoEmailsSent: 0,
    verifiedHumanClicks: 0,
    demoSessionsLaunched: 0,
    inboundReplies: 0,
    humanClicksCount: 0,
    demosExploredCount: 0,
    roiModeledCount: 0,
    ownerProposalsCount: 0,
    trialsProvisionedCount: 0,
  }));
  const closingVelocity = {
    humanClicksCount: Number(autonomousScorecard.humanClicksCount || 0),
    demosExploredCount: Number(autonomousScorecard.demosExploredCount || 0),
    roiModeledCount: Number(autonomousScorecard.roiModeledCount || 0),
    ownerProposalsCount: Number(autonomousScorecard.ownerProposalsCount || 0),
    trialsProvisionedCount: Number(autonomousScorecard.trialsProvisionedCount || 0),
  };
  const velocityDigestNote =
    closingVelocity.humanClicksCount +
      closingVelocity.demosExploredCount +
      closingVelocity.roiModeledCount +
      closingVelocity.ownerProposalsCount +
      closingVelocity.trialsProvisionedCount >
    0
      ? ` | 24h Closing: ${closingVelocity.humanClicksCount} Click(s), ${closingVelocity.demosExploredCount} Demo(s), ${closingVelocity.roiModeledCount} ROI Model(s), ${closingVelocity.ownerProposalsCount} Proposal(s), ${closingVelocity.trialsProvisionedCount} Trial(s)`
      : '';

  const batchIdsSig = [
    ...emailedCaptured.map(({ raw }) => `c:${raw.id}`),
    ...emailedSocial.map(({ raw }) => `s:${raw.id}`),
  ].join('|');
  const batchHash = createHash('sha256').update(batchIdsSig).digest('hex').slice(0, 12);
  const slotTitlePrefix = digestSlot.label ? `${digestSlot.label} Lead Digest` : 'Lead Digest';
  const digestCrmPath = `/admin/growth-leads?tab=${newInboundCount > 0 ? 'captured' : 'auto_outreach&view=awaiting_review'}`;
  const crmUrl = buildPublicUrl(digestCrmPath);
  const awaitingReviewUrl = buildPublicUrl('/admin/growth-leads?tab=auto_outreach&view=awaiting_review');
  const hotJaqkOutreachVisitors = await loadAttributedJaqkDigestPriorityProspects(supabase, {
    sinceIso: since24hIso,
  });
  const hotJaqkDigestHtml = renderHotJaqkDigestPriorityHtml(hotJaqkOutreachVisitors, awaitingReviewUrl);
  const hotJaqkDigestTextLines = renderHotJaqkDigestPriorityText(hotJaqkOutreachVisitors, awaitingReviewUrl);
  const autoEmailedNote =
    Number(autonomousOutreach?.touch1SentCount || 0) > 0
      ? `, ${Number(autonomousOutreach.touch1SentCount)} Auto-Contacted`
      : '';
  const eventsHandraiserNote =
    jaqkDemoHandraisersCount > 0
      ? `, ${jaqkDemoHandraisersCount} Club JAQK In-Demo Clone Hand-Raiser(s)`
      : '';
  const hotJaqkBodyNote =
    hotJaqkOutreachVisitors.length > 0
      ? `[#1 Hot Priority: ${hotJaqkOutreachVisitors.length} Attributed Club JAQK Prospect(s)] `
      : '';

  const notifyRes = await deliverOwnerNotification(
    supabase,
    {
      userId: OWNER_USER_ID,
      type: 'system',
      title: `${slotTitlePrefix}: ${newInboundCount} Inbound Funnel Lead${newInboundCount === 1 ? '' : 's'} & ${newScrapedContactsCount} Scraped Venue Contact${newScrapedContactsCount === 1 ? '' : 's'}`,
      body: `${hotJaqkBodyNote}${newInboundCount} Inbound Funnel Lead(s)${eventsHandraiserNote}, ${newScrapedContactsCount} Scraped Venue Contact(s), ${trueSocialCount} Public Intent Thread(s)${autoEmailedNote}${velocityDigestNote}.`,
      url: hotJaqkOutreachVisitors.length > 0 ? '/admin/growth-leads?tab=auto_outreach&view=awaiting_review' : digestCrmPath,
      tag: `growth-lead-digest-${effectiveSlotKey}-${batchHash}`,
      data: {
        source: 'growth-scheduled-lead-digest',
        digestSlotKey: effectiveSlotKey,
        newInboundCount,
        newScrapedContactsCount,
        jaqkDemoHandraisersCount,
        hotJaqkProspectsCount: hotJaqkOutreachVisitors.length,
        awaitingReviewUrl,
        topProspectOrganization,
        topProspectJaqkDemoUrl,
        undigestedCaptured: trueCapturedCount,
        undigestedSocial: trueSocialCount,
        previewCapturedCount: emailedCaptured.length,
        previewSocialCount: undigestedSocial.length,
        ...closingVelocity,
      },
    },
    notifyFn
  );

  let emailSent = false;
  if (
    ownerContact.email &&
    !(await isContactSuppressed(supabase, ownerContact.email, null))
  ) {
    const renderCapturedDigestRow = ({ raw, projected: c }, borderHex = '#1e3a5f') => {
      const triage = buildOwnerTriageActionUrls('captured', c.id);
      const leadCrmUrl = buildPublicUrl(
        `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(c.id))}`
      );
      const personalizedJaqkUrl = buildPersonalizedProspectJaqkUrl(c, SITE_ORIGIN);
      const isJaqkCloneHandraiser =
        String(raw?.utm_source || c.utm_source || '').trim().toLowerCase() ===
          'jaqk_in_demo_clone' || Boolean(raw?.tool_config?.jaqkDemoHandraiserAt);
      const label = sanitizeDashes(
        c.organization_name || c.matched_venue_name || c.display_name || c.table_code || 'Organizer'
      );
      return [
        `<div style="background:#081121;border:1px solid ${isJaqkCloneHandraiser ? '#5cc8fb' : borderHex};padding:12px 14px;margin-bottom:10px;">`,
        `<div style="font-size:14px;font-weight:800;color:#f8fafc;">${isJaqkCloneHandraiser ? '[CLUB JAQK CLONE HAND-RAISER] ' : ''}${escapeHtml(label)} (Score ${Number(c.whale_score || 68)} | ${escapeHtml(c.vertical)})</div>`,
        `<div style="font-size:12px;color:#cbd5e1;margin:4px 0 8px;">${escapeHtml([c.email, c.phone_e164, c.city, c.state].filter(Boolean).join(' | '))}</div>`,
        `<a href="${escapeHtml(leadCrmUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Open Lead</a>`,
        `<a href="${escapeHtml(personalizedJaqkUrl)}" style="color:#7dd3fc;font-size:12px;font-weight:700;margin-right:10px;">1-Tap JAQK Demo Link</a>`,
        `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#5cc8fb;font-size:12px;font-weight:700;margin-right:10px;">Mark Contacted</a>`,
        `<a href="${escapeHtml(triage.vipStarredUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Star VIP</a>`,
        `<a href="${escapeHtml(triage.snooze7dUrl)}" style="color:#cbd5e1;font-size:12px;margin-right:10px;">Snooze 7d</a>`,
        `<a href="${escapeHtml(triage.suppressUrl)}" style="color:#f87171;font-size:12px;">Suppress</a>`,
        '</div>',
      ].join('');
    };

    const inboundRowsHtml = emailedInbound
      .map((item) => renderCapturedDigestRow(item, '#38bdf8'))
      .join('');
    const scrapedRowsHtml = emailedScraped
      .map((item) => renderCapturedDigestRow(item, '#1e3a5f'))
      .join('');

    const socialRowsHtml = emailedSocial
      .map(({ projected: s }) => {
        const triage = buildOwnerTriageActionUrls('social', s.id);
        const draft = sanitizeDashes(s.approval_draft_text || buildGovernanceSafeSocialDraft(s));
        return [
          '<div style="background:#081121;border:1px solid #1e293b;padding:12px 14px;margin-bottom:10px;">',
          `<div style="font-size:14px;font-weight:800;color:#f8fafc;">@${escapeHtml(s.author_handle)} on ${escapeHtml(s.platform)} (Score ${Number(s.whale_score || 60)})</div>`,
          `<div style="font-size:12px;color:#94a3b8;margin:6px 0;"><strong>Disclosure Draft:</strong> ${escapeHtml(draft)}</div>`,
          `<a href="${escapeHtml(s.post_url)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:12px;">Open Thread</a>`,
          `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#5cc8fb;font-size:12px;font-weight:700;margin-right:10px;">Mark Contacted</a>`,
          `<a href="${escapeHtml(triage.vipStarredUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Star VIP</a>`,
          `<a href="${escapeHtml(triage.snooze7dUrl)}" style="color:#cbd5e1;font-size:12px;margin-right:10px;">Snooze 7d</a>`,
          `<a href="${escapeHtml(triage.suppressUrl)}" style="color:#f87171;font-size:12px;">Suppress</a>`,
          '</div>',
        ].join('');
      })
      .join('');

    const subject = `${slotTitlePrefix} (${newInboundCount} Inbound, ${newScrapedContactsCount} Scraped) - Smarter.Poker`;
    const scorecardHtml = [
      '<div style="background:#081121;border:1px solid #1e3a5f;padding:10px 14px;margin:0 0 14px;font-size:12px;color:#cbd5e1;">',
      '<div style="font-weight:800;color:#38bdf8;margin-bottom:4px;">Digest Bucket Breakdown &amp; 24h Closing Velocity</div>',
      `<div style="margin-bottom:4px;">Inbound Funnel Leads: <strong>${newInboundCount}</strong> | Scraped Venue Contacts: <strong>${newScrapedContactsCount}</strong> | Public Intent Threads: <strong>${trueSocialCount}</strong></div>`,
      `<div>Sites Crawled: <strong>${Number(autonomousScorecard.websitesCrawled || 0)}</strong> | Emails Extracted: <strong>${Number(autonomousScorecard.emailsExtracted || 0)}</strong> | Auto-Emails Sent: <strong>${Number(autonomousScorecard.autoEmailsSent || 0)}</strong> | Inbound Replies: <strong>${Number(autonomousScorecard.inboundReplies || 0)}</strong></div>`,
      `<div style="margin-top:4px;">Human Clicks: <strong>${closingVelocity.humanClicksCount}</strong> | Demos Explored: <strong>${closingVelocity.demosExploredCount}</strong> | ROI Modeled: <strong>${closingVelocity.roiModeledCount}</strong> | Owner Proposals: <strong>${closingVelocity.ownerProposalsCount}</strong> | Trials Provisioned: <strong>${closingVelocity.trialsProvisionedCount}</strong></div>`,
      '</div>',
    ].join('');
    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:26px 22px;max-width:640px;margin:0 auto;border:1px solid #1d4ed8;">',
      `<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">${escapeHtml(slotTitlePrefix.toUpperCase())} (8 AM / 12 PM / 5 PM CT)</div>`,
      `<h1 style="font-size:20px;margin:10px 0 14px;color:#f8fafc;">${newInboundCount} Inbound Funnel Leads &amp; ${newScrapedContactsCount} Scraped Venue Contacts</h1>`,
      scorecardHtml,
      hotJaqkDigestHtml,
      `<h2 style="font-size:15px;color:#5cc8fb;margin:16px 0 8px;">Inbound Funnel Leads (${newInboundCount})</h2>${inboundRowsHtml || '<p style="font-size:12px;color:#94a3b8;margin:0 0 10px;">Zero new human inbound funnel leads in this window.</p>'}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Scraped Venue Contacts (${newScrapedContactsCount})</h2>${scrapedRowsHtml || '<p style="font-size:12px;color:#94a3b8;margin:0 0 10px;">Zero new background scraped venue contacts in this window.</p>'}`,
      socialRowsHtml ? `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Public Intent Threads (${trueSocialCount})</h2>${socialRowsHtml}` : '',
      `<p style="margin:16px 0;"><a href="${escapeHtml(awaitingReviewUrl)}" style="display:inline-block;padding:10px 18px;background:#00d4ff;color:#0b1220;font-weight:800;font-size:14px;text-decoration:none;margin-right:10px;">Review &amp; Approve Verified Drafts</a><a href="${escapeHtml(crmUrl)}" style="display:inline-block;padding:10px 18px;background:#131e32;color:#f8fafc;border:1px solid #38bdf8;font-weight:700;font-size:14px;text-decoration:none;">Open Growth Leads Command Center</a></p>`,
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `Scheduled 3x/Day Lead Digest (8:00 AM, 12:00 PM &amp; 5:00 PM CT - Sent Only When New Undigested Leads Exist). <a href="${escapeHtml(crmUrl)}" style="color:#38bdf8;">Manage In Growth Leads CRM</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const textLines = [
      `SMARTER.POKER ${slotTitlePrefix.toUpperCase()}`,
      `Inbound Funnel Leads: ${newInboundCount} | Scraped Venue Contacts: ${newScrapedContactsCount} | Public Intent Threads: ${trueSocialCount}`,
      `24h Autonomous Outreach Machine: ${Number(autonomousScorecard.websitesCrawled || 0)} Sites Crawled | ${Number(autonomousScorecard.emailsExtracted || 0)} Emails Extracted | ${Number(autonomousScorecard.autoEmailsSent || 0)} Auto-Sent | ${Number(autonomousScorecard.inboundReplies || 0)} Replies`,
      `24h Closing Velocity: ${closingVelocity.humanClicksCount} Human Clicks | ${closingVelocity.demosExploredCount} Demos Explored | ${closingVelocity.roiModeledCount} ROI Modeled | ${closingVelocity.ownerProposalsCount} Owner Proposals | ${closingVelocity.trialsProvisionedCount} Trials Provisioned`,
      `Review & Approve Verified Outreach Drafts: ${awaitingReviewUrl}`,
      ...hotJaqkDigestTextLines,
      '',
      `INBOUND FUNNEL LEADS (${newInboundCount}):`,
      ...emailedInbound.map(({ projected: c }) => {
        const triage = buildOwnerTriageActionUrls('captured', c.id);
        return sanitizeDashes(
          `- [Inbound ${c.vertical}] ${c.organization_name || c.display_name || c.table_code} (Score ${c.whale_score || 68}) | Contacted: ${triage.contactedUrl}`
        );
      }),
      '',
      `SCRAPED VENUE CONTACTS (${newScrapedContactsCount}):`,
      ...emailedScraped.map(({ projected: c }) => {
        const triage = buildOwnerTriageActionUrls('captured', c.id);
        return sanitizeDashes(
          `- [Scraped ${c.vertical}] ${c.organization_name || c.display_name || c.table_code} (Score ${c.whale_score || 68}) | Contacted: ${triage.contactedUrl}`
        );
      }),
      ...emailedSocial.map(({ projected: s }) => {
        const triage = buildOwnerTriageActionUrls('social', s.id);
        const draft = sanitizeDashes(s.approval_draft_text || buildGovernanceSafeSocialDraft(s));
        return [
          `- [${s.platform}] @${s.author_handle}: ${s.post_url}`,
          `  Draft: ${draft}`,
          `  Contacted: ${triage.contactedUrl}`,
        ].join('\n');
      }),
      '',
      `Manage In Growth Leads CRM: ${crmUrl}`,
      FOOTER_POSTAL_LINE,
    ];

    const mailRes = await sendTransactionalEmail({
      to: ownerContact.email,
      subject,
      html,
      text: textLines.join('\n'),
      idempotencyKey: `growth-lead-digest-${effectiveSlotKey}-${batchHash}`,
      fetchImpl,
    });
    emailSent = Boolean(mailRes?.ok);
  }

  const canMarkDigested = emailSent === true || (!ownerContact.email && Boolean(notifyRes?.ok));
  if (canMarkDigested) {
    for (const { raw } of emailedSocial) {
      if (!raw?.id) continue;
      const nextNotes = serializeSocialLeadMeta(raw.admin_notes, {
        hourlyDigestIncludedAt: nowIso,
      });
      try {
        const upd = supabase.from('growth_social_leads').update({
          hourly_digest_included_at: nowIso,
          admin_notes: nextNotes,
          updated_at: nowIso,
        });
        if (upd && typeof upd.eq === 'function') {
          await Promise.resolve(upd.eq('id', raw.id).select('id')).catch(() => null);
        }
      } catch {
        /* fail-soft social digest stamp */
      }
    }

    for (const { raw } of emailedCaptured) {
      if (!raw?.id) continue;
      const nextTc = {
        ...(raw.tool_config && typeof raw.tool_config === 'object' ? raw.tool_config : {}),
        hourlyDigestIncludedAt: nowIso,
      };
      try {
        const upd = supabase
          .from('growth_captured_leads')
          .update({ tool_config: nextTc, updated_at: nowIso });
        if (upd && typeof upd.eq === 'function') {
          await Promise.resolve(upd.eq('id', raw.id).select('id')).catch(() => null);
        }
      } catch {
        /* fail-soft captured digest stamp */
      }
    }
  }

  const didSend = Boolean(emailSent || notifyRes?.ok);
  return {
    ok: true,
    triggered: didSend,
    digestSent: didSend,
    emailSent,
    bellOk: Boolean(notifyRes?.ok),
    digestSlotKey: effectiveSlotKey,
    scheduledDigestHoursCt: OWNER_LEAD_DIGEST_HOURS_CT,
    newInboundCount,
    newScrapedContactsCount,
    jaqkDemoHandraisersCount,
    topProspectOrganization,
    topProspectJaqkDemoUrl,
    inboundHumanCount: newInboundCount,
    scrapedContactCount: newScrapedContactsCount,
    undigestedCapturedCount: trueCapturedCount,
    undigestedSocialCount: trueSocialCount,
    emailedCapturedCount: canMarkDigested ? emailedCaptured.length : 0,
    emailedInboundCount: canMarkDigested ? emailedInbound.length : 0,
    emailedScrapedContactsCount: canMarkDigested ? emailedScraped.length : 0,
    emailedSocialCount: canMarkDigested ? emailedSocial.length : 0,
  };
}

export async function runHourlyLeadDeltaAlert(supabase, options = {}) {
  return await maybeTriggerScheduledOwnerDigestFromEvents(supabase, options);
}

export async function runDailyOwnerLeadDigest(supabase, options = {}) {
  return await maybeTriggerScheduledOwnerDigestFromEvents(supabase, options);
}

async function maybeRunScheduledWatchdogCheck(
  supabase,
  {
    cronKey,
    dayKey,
    scorecard = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function' || !cronKey || !dayKey) {
    return null;
  }
  try {
    const existingRes = await Promise.resolve(
      supabase
        .from('cron_health_log')
        .select('cron_name, metadata')
        .eq('cron_name', cronKey)
        .maybeSingle()
    ).catch(() => ({ data: null }));
    if (existingRes?.data?.metadata?.dayKey === dayKey) {
      return { skipped: true, reason: 'already_ran_for_day', dayKey };
    }
  } catch {
    /* fail-open dedupe check */
  }

  const startedMs = Date.now();
  const [result, selfTest] = await Promise.all([
    runGrowthPipelineWatchdog(supabase, {
      dryRun: false,
      scorecard,
      referenceDate,
      fetchImpl,
      notifyFn,
    }),
    cronKey === 'growth-premarket-selftest'
      ? runGrowthPreMarketSelfTest(supabase, { referenceDate, fetchImpl }).catch(() => null)
      : Promise.resolve(null),
  ]);
  const recordedAt = new Date().toISOString();
  const durationMs = Math.max(0, Date.now() - startedMs);
  const healthyOverall = Boolean(result?.healthy) && (selfTest ? Boolean(selfTest.ok) : true);
  try {
    const q = supabase.from('cron_health_log');
    if (q && typeof q.upsert === 'function') {
      const ups = q.upsert(
        {
          cron_name: cronKey,
          last_run_at: recordedAt,
          last_status: result?.ok && (selfTest ? selfTest.ok : true) ? 'success' : 'error',
          last_duration_ms: durationMs,
          error_message: result?.ok ? null : result?.error || null,
          metadata: {
            dayKey,
            scorecard,
            recordedAt,
            durationMs,
            healthy: healthyOverall,
            anomaliesCount: Number(result?.anomalies?.length || 0),
            scorecardDelivered: Boolean(result?.scorecardDelivered),
            ...(selfTest ? { selfTest } : {}),
          },
        },
        { onConflict: 'cron_name' }
      );
      const op = ups && typeof ups.select === 'function' ? ups.select('cron_name') : ups;
      await Promise.resolve(op).catch(() => null);
    }
  } catch {
    /* fail-open telemetry write */
  }
  return {
    ran: true,
    dayKey,
    scorecard,
    healthy: healthyOverall,
    ...(selfTest ? { selfTest } : {}),
  };
}

export async function dispatchPostGalaSaveTheDateRecaps(
  supabase,
  {
    dryRun = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, candidatesCount: 0, sentCount: 0 };
  }
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();

  let charityHosts = [];
  try {
    let q = supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, vertical, role_type, email, phone_e164, sms_opt_in, online_opt_in, contact_key, display_name, organization_name, state, event_date, expected_players, triage_status, roster_quarantined_at, utm_source, tool_config, created_at, updated_at'
      )
      .eq('vertical', 'charities')
      .is('parent_table_code', null);
    if (typeof q.order === 'function') {
      q = q.order('created_at', { ascending: false });
    }
    const res = await q.limit(100);
    charityHosts = !res?.error && Array.isArray(res?.data) ? res.data : [];
  } catch {
    charityHosts = [];
  }

  const eligible = [];
  for (const host of charityHosts) {
    if (!host?.id || !host?.table_code) continue;
    if (isScrapedColdLead(host)) continue;
    if (isSyntheticGrowthRecord(host) || host?.tool_config?.isSyntheticProbe === true) continue;
    if (host.triage_status === 'suppressed' || host?.tool_config?.triageStatus === 'suppressed') {
      continue;
    }
    if (host.roster_quarantined_at) continue;
    if (host.online_opt_in === false) continue;

    const cleanEmail =
      typeof host.email === 'string' && host.email.includes('@')
        ? host.email.trim().toLowerCase()
        : '';
    if (!cleanEmail) continue;

    const tc =
      host.tool_config && typeof host.tool_config === 'object' && !Array.isArray(host.tool_config)
        ? host.tool_config
        : {};
    if (tc.postGalaSaveTheDateSentAt) continue;

    let completedReferenceMs = NaN;
    const explicitCompletedIso = tc.eventCompletedAt || tc.galaCompletedAt || tc.completedAt || null;
    if (explicitCompletedIso) {
      completedReferenceMs = Date.parse(String(explicitCompletedIso));
    } else {
      const eventDateStr = String(host.event_date || tc.eventDate || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(eventDateStr)) {
        // End of event day UTC (`YYYY-MM-DD` + 24h), requiring +18h elapsed after gala night
        completedReferenceMs = Date.parse(`${eventDateStr}T00:00:00Z`) + 24 * 60 * 60 * 1000;
      }
    }

    if (!Number.isFinite(completedReferenceMs)) continue;
    const elapsedSinceCompletionMs = nowMs - completedReferenceMs;
    if (
      elapsedSinceCompletionMs < 18 * 60 * 60 * 1000 ||
      elapsedSinceCompletionMs > 14 * 24 * 60 * 60 * 1000
    ) {
      continue;
    }

    eligible.push({ host, cleanEmail, tc });
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      candidatesCount: eligible.length,
      sentCount: 0,
    };
  }

  let sentCount = 0;
  for (const { host, cleanEmail, tc } of eligible) {
    if (isScrapedColdLead(host)) continue;
    if (!inSendHours(host.state || null, refDate)) continue;
    const cleanPhone =
      typeof host.phone_e164 === 'string' && host.phone_e164.trim() ? host.phone_e164.trim() : null;
    if (await isContactSuppressed(supabase, cleanEmail, cleanPhone)) continue;

    const code = String(host.table_code || '').trim().toUpperCase();
    let clockRow = null;
    try {
      const { data: cRows } = await supabase
        .from('growth_live_clocks')
        .select('table_code, event_title, total_entrants, sponsor_banners')
        .eq('table_code', code)
        .limit(1);
      clockRow = Array.isArray(cRows) ? cRows[0] || null : cRows || null;
    } catch {
      clockRow = null;
    }

    const nextTc = {
      ...tc,
      postGalaSaveTheDateSentAt: nowIso,
    };
    const { data: claimedRows, error: claimErr } = await supabase
      .from('growth_captured_leads')
      .update({ tool_config: nextTc, updated_at: nowIso })
      .eq('id', host.id)
      .select('id');
    if (claimErr || !Array.isArray(claimedRows) || claimedRows.length === 0) continue;

    const hostFallbackKey = `email:${cleanEmail}`;
    const resolvedKey =
      (typeof host.contact_key === 'string' && host.contact_key.trim()) || hostFallbackKey;
    const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey, hostFallbackKey);
    const tableScanUrl = buildPublicUrl(`/table-scan/${encodeURIComponent(code)}`);
    const saveTheDateUrl = buildPublicUrl(
      `/start/charity-poker?rebook=${encodeURIComponent(code)}`
    );
    const orgLabel = sanitizeDashes(
      String(host.organization_name || clockRow?.event_title || tc.eventTitle || 'Charity Poker Gala')
        .trim()
        .slice(0, 120)
    );
    const hostName = sanitizeDashes(
      String(host.display_name || host.organization_name || 'Organizer').trim().slice(0, 80)
    );
    const sponsorList = Array.isArray(clockRow?.sponsor_banners) && clockRow.sponsor_banners.length > 0
      ? clockRow.sponsor_banners
      : Array.isArray(tc.sponsorBanners)
        ? tc.sponsorBanners
        : [];
    const sponsorNames = sponsorList
      .map((s) => String(s?.businessName || s?.name || '').trim())
      .filter(Boolean)
      .slice(0, 8);
    const sponsorSummaryLine =
      sponsorNames.length > 0
        ? `Showcased Table Sponsors (${sponsorNames.length}): ${sponsorNames.join(', ')}.`
        : 'Lock In Your Presenting, Final Table, And Table Sponsors Early For Next Season.';

    const subject = `${orgLabel} Recap & Annual Save-The-Date (${code}) - Smarter.Poker`;
    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #0ea5e9;">',
      '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">POST-GALA ORGANIZER RECAP &amp; SAVE-THE-DATE</div>',
      `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">${escapeHtml(orgLabel)} (${escapeHtml(code)})</h1>`,
      `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 16px;">Hi ${escapeHtml(hostName)}, thank you for running your charity poker fundraiser on Smarter.Poker. ${escapeHtml(sponsorSummaryLine)}</p>`,
      '<div style="margin:0 0 18px;">',
      `<a href="${escapeHtml(saveTheDateUrl)}" style="display:inline-block;padding:12px 18px;margin:0 10px 10px 0;background:#0ea5e9;color:#04101d;font-weight:900;font-size:14px;text-decoration:none;">Clone Settings &amp; Save Next Year&#39;s Gala Date</a>`,
      `<a href="${escapeHtml(tableScanUrl)}" style="display:inline-block;padding:12px 18px;margin:0 0 10px 0;background:#081526;border:1px solid #38bdf8;color:#38bdf8;font-weight:800;font-size:14px;text-decoration:none;">Open Donor Seat &amp; Event Pass</a>`,
      '</div>',
      '<div style="background:#081526;border:1px solid #1e3a5f;padding:16px;margin-bottom:18px;">',
      `<p style="margin:0 0 10px;font-size:14px;"><strong>1. Annual Save-The-Date Gala Setup:</strong><br><a href="${escapeHtml(saveTheDateUrl)}" style="color:#38bdf8;">${escapeHtml(saveTheDateUrl)}</a></p>`,
      `<p style="margin:0;font-size:14px;"><strong>2. Donor Check-In &amp; Table Pass:</strong><br><a href="${escapeHtml(tableScanUrl)}" style="color:#38bdf8;">${escapeHtml(tableScanUrl)}</a></p>`,
      '</div>',
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `You are receiving this post-gala organizer recap because you created charity event ${escapeHtml(code)} on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#38bdf8;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const text = [
      'SMARTER.POKER POST-GALA ORGANIZER RECAP & ANNUAL SAVE-THE-DATE',
      `${orgLabel} (Table ${code})`,
      '',
      `Hi ${hostName}, thank you for hosting your charity poker fundraiser on Smarter.Poker.`,
      sponsorSummaryLine,
      '',
      `- Clone Settings & Save Next Year's Gala Date: ${saveTheDateUrl}`,
      `- Donor Check-In & Table Pass: ${tableScanUrl}`,
      '',
      `One-Click Unsubscribe: ${unsubscribeUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');

    const cycleKey = String(host.event_date || tc.eventDate || nowIso.slice(0, 10));
    const mailRes = await sendTransactionalEmail({
      to: cleanEmail,
      subject,
      html,
      text,
      idempotencyKey: `growth-post-gala-save-date-${host.id}-${cycleKey}`,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      fetchImpl,
    });

    if (mailRes && mailRes.ok) {
      sentCount += 1;
    } else {
      const rollbackTc = { ...tc };
      delete rollbackTc.postGalaSaveTheDateSentAt;
      await Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .update({ tool_config: rollbackTc, updated_at: nowIso })
          .eq('id', host.id)
          .select('id')
      ).catch(() => null);
    }
  }

  return {
    ok: true,
    dryRun: false,
    candidatesCount: eligible.length,
    sentCount,
  };
}

export function resolveBookedSetupCallTargetMs(bookedAtIso, slotKeyOrText) {
  const bookedMs = Date.parse(String(bookedAtIso || ''));
  if (!Number.isFinite(bookedMs)) return null;
  const bookedCt = getChicagoCalendarParts(new Date(bookedMs));
  const rawSlot = String(slotKeyOrText || '').trim().toLowerCase();
  if (!rawSlot) return null;

  const ctTarget = (() => {
    const explicitClockMatch = /\b(\d{1,2})(?::(\d{2}))\s*(am|pm)\b/i.exec(rawSlot) ||
      /\b(\d{1,2})\s*(am|pm)\b/i.exec(rawSlot);
    if (explicitClockMatch) {
      const hasMinutes = explicitClockMatch.length === 4;
      let hour = Number(explicitClockMatch[1]);
      const minute = hasMinutes ? Number(explicitClockMatch[2]) : 0;
      const meridiem = String(explicitClockMatch[hasMinutes ? 3 : 2] || '').toLowerCase();
      if (hour >= 1 && hour <= 12 && minute >= 0 && minute <= 59) {
        if (meridiem === 'pm' && hour < 12) hour += 12;
        if (meridiem === 'am' && hour === 12) hour = 0;
        const addDays = rawSlot.includes('tomorrow') ? 1 : 0;
        return { addDays, hour, minute };
      }
    }
    if (rawSlot.includes('tomorrow') && rawSlot.includes('morning')) {
      return { addDays: 1, hour: 10, minute: 0 };
    }
    if (rawSlot.includes('tomorrow') && rawSlot.includes('afternoon')) {
      return { addDays: 1, hour: 14, minute: 0 };
    }
    if (rawSlot.includes('tomorrow') && rawSlot.includes('evening')) {
      return { addDays: 1, hour: 17, minute: 0 };
    }
    if (rawSlot.includes('tomorrow')) return { addDays: 1, hour: 10, minute: 0 };
    if (rawSlot.includes('today') && rawSlot.includes('morning')) {
      return { addDays: 0, hour: 10, minute: 0 };
    }
    if (rawSlot.includes('today') && rawSlot.includes('evening')) {
      return { addDays: 0, hour: 17, minute: 0 };
    }
    if (rawSlot.includes('today') || rawSlot === 'today_afternoon') {
      return { addDays: 0, hour: 14, minute: 0 };
    }
    if (rawSlot.includes('evening') || rawSlot === 'this_week_evening') {
      return { addDays: 0, hour: 17, minute: 0 };
    }
    return null;
  })();

  if (!ctTarget) return null;
  const targetIsoDate = addCalendarDaysIso(bookedCt.isoDate, ctTarget.addDays);
  const hh = String(ctTarget.hour).padStart(2, '0');
  const mm = String(ctTarget.minute || 0).padStart(2, '0');
  // Probe UTC timestamp corresponding to targetIsoDate at ctTarget.hour:ctTarget.minute America/Chicago
  const approxUtcMs = Date.parse(`${targetIsoDate}T${hh}:${mm}:00Z`);
  if (!Number.isFinite(approxUtcMs)) return null;
  // Adjust for Chicago UTC offset (-5 CDT or -6 CST)
  for (const offsetHours of [5, 6]) {
    const candidateMs = approxUtcMs + offsetHours * 3600000;
    const candidateCt = getChicagoCalendarParts(new Date(candidateMs));
    if (
      candidateCt.isoDate === targetIsoDate &&
      candidateCt.hour === ctTarget.hour &&
      candidateCt.minute === (ctTarget.minute || 0)
    ) {
      return candidateMs;
    }
  }
  return approxUtcMs + 6 * 3600000;
}

export async function dispatchUpcomingSetupCallReminders(
  supabase,
  {
    dryRun = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, remindersSentCount: 0 };
  }
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  if (!inSendHours(null, refDate)) {
    return { ok: true, heldQuietHours: true, remindersSentCount: 0 };
  }
  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();
  const since7dIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();

  let rows = [];
  try {
    const res = await Promise.resolve(
      supabase
        .from('growth_captured_leads')
        .select('id, organization_name, email, phone_e164, contact_key, triage_status, tool_config, updated_at')
        .eq('vertical', 'poker_clubs')
        .neq('triage_status', 'suppressed')
        .not('tool_config->>bookedSetupSlot', 'is', null)
        .is('tool_config->>setupCallReminderSentAt', null)
        .gte('updated_at', since7dIso)
        .limit(25)
    ).catch(() => ({ data: [] }));
    rows = Array.isArray(res?.data) ? res.data : [];
  } catch {
    rows = [];
  }

  let remindersSentCount = 0;
  for (const row of rows) {
    const tc = row?.tool_config && typeof row.tool_config === 'object' ? row.tool_config : {};
    if (tc.isSyntheticProbe || tc.setupCallReminderSentAt) continue;
    const slotLabel = String(tc.bookedSetupSlot || '').trim();
    const bookedAt = tc.setupCallBookedAt || row.updated_at;
    const targetMs = resolveBookedSetupCallTargetMs(bookedAt, slotLabel);
    if (!targetMs) continue;
    const msUntilCall = targetMs - nowMs;
    // Fire within T-2.5h to T-10m pre-call window
    if (msUntilCall > 150 * 60 * 1000 || msUntilCall < 10 * 60 * 1000) continue;
    if (dryRun) {
      remindersSentCount += 1;
      continue;
    }

    const cleanOrg = String(row.organization_name || 'Your Poker Room').trim().slice(0, 120);
    let sentAny = false;
    if (row.email && !(await isContactSuppressed(supabase, row.email, row.phone_e164 || null))) {
      const unsubUrl = buildGrowthUnsubscribeUrl(row.contact_key || row.email, row.email);
      const safeOrgHtml = escapeHtml(cleanOrg);
      const safeSlotHtml = escapeHtml(slotLabel);
      const mailRes = await sendTransactionalEmail({
        to: String(row.email).trim().toLowerCase(),
        subject: `Reminder: Your 10-Minute Club Commander Setup Call For ${cleanOrg}`,
        text: `Friendly Reminder: Your Requested 10-Minute Club Commander Setup Call For ${cleanOrg} (${slotLabel}) Is Coming Up In About 2 Hours.\n\nPreview Live 24/7 Sample Floor Before We Speak: https://smarter.poker/commander/demo\n\nUnsubscribe: ${unsubUrl}\n${FOOTER_POSTAL_LINE}`,
        html: `<div style="background:#060d1a;color:#f8fafc;padding:24px;font-family:sans-serif;border:1px solid #1d4ed8;"><h2 style="margin:0 0 10px;color:#38bdf8;">Upcoming 10-Minute Setup Call Reminder</h2><p style="margin:0 0 12px;color:#cbd5e1;">Room: <strong>${safeOrgHtml}</strong><br/>Requested Window: <strong>${safeSlotHtml}</strong> (Starting Soon)</p><p style="margin:0 0 14px;"><a href="https://smarter.poker/commander/demo" style="color:#5cc8fb;font-weight:700;">Open 24/7 Live Sample Floor Preview</a></p><p style="font-size:12px;color:#94a3b8;margin:0;"><a href="${escapeHtml(unsubUrl)}" style="color:#94a3b8;">Unsubscribe</a> | ${escapeHtml(FOOTER_POSTAL_LINE)}</p></div>`,
        headers: {
          'List-Unsubscribe': `<${unsubUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
        idempotencyKey: `setup-call-2h-reminder-${row.id}`,
        fetchImpl,
      });
      sentAny = Boolean(mailRes?.ok);
    }

    const bellRes = await deliverOwnerNotification(
      supabase,
      {
        userId: OWNER_USER_ID,
        type: 'system',
        title: `Setup Call In ~2h: ${cleanOrg}`,
        body: `Requested Slot: ${slotLabel} | Contact: ${row.phone_e164 || row.email || 'See CRM'}.`,
        url: `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(row.id))}`,
        tag: `growth-setup-call-2h-${row.id}`,
        data: { source: 'growth-setup-call-reminder', leadId: row.id, slot: slotLabel },
      },
      notifyFn
    );
    if (sentAny || bellRes?.ok) {
      remindersSentCount += 1;
      const nextTc = { ...tc, setupCallReminderSentAt: nowIso };
      await Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .update({ tool_config: nextTc, updated_at: nowIso })
          .eq('id', row.id)
          .select('id')
      ).catch(() => null);
    }
  }
  return { ok: true, remindersSentCount };
}

function getChicagoWeekdayShort(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: CHICAGO_TIMEZONE,
    weekday: 'short',
  }).format(d);
}

/**
 * Builds the Weekly Executive Funnel P&L Scorecard across the trailing 7 days:
 * `Scraped -> MX Verified -> Sent -> Bounced -> Human Clicks -> Club JAQK Demos -> ROI Models -> Replies -> Trials -> Top Vertical & Subject Variant`.
 */
export async function buildWeeklyExecutiveFunnelScorecard(
  supabase,
  { referenceDate = new Date() } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const since7dIso = new Date(refDate.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const empty = {
    sinceIso: since7dIso,
    scrapedCount: 0,
    mxVerifiedCount: 0,
    sentCount: 0,
    bouncedCount: 0,
    humanClicksCount: 0,
    clubJaqkDemosCount: 0,
    roiModelsCount: 0,
    repliesCount: 0,
    trialsCount: 0,
    topVertical: 'poker_clubs',
    topSubjectVariant: 'a',
    summaryLine: '',
  };
  if (!supabase || typeof supabase.from !== 'function') return empty;

  let queueRows = [];
  let venuesCrawled = 0;
  let seriesCrawled = 0;
  try {
    const [qRes, vRes, sRes] = await Promise.all([
      Promise.resolve(
        supabase
          .from('growth_auto_outreach_queue')
          .select(
            'id, vertical, outreach_status, subject_variant, mx_verified_at, touch1_sent_at, human_click_count, demo_launched_at, replied_at, trial_provisioned_at, metadata, created_at, updated_at'
          )
          .gte('updated_at', since7dIso)
          .limit(600)
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        supabase
          .from('poker_venues')
          .select('id', { count: 'exact', head: true })
          .gte('last_outreach_crawled_at', since7dIso)
      ).catch(() => ({ count: 0 })),
      Promise.resolve(
        supabase
          .from('poker_series')
          .select('id', { count: 'exact', head: true })
          .gte('last_outreach_crawled_at', since7dIso)
      ).catch(() => ({ count: 0 })),
    ]);
    queueRows = Array.isArray(qRes?.data) ? qRes.data : [];
    venuesCrawled = Number(vRes?.count || 0);
    seriesCrawled = Number(sRes?.count || 0);
  } catch {
    queueRows = [];
  }

  let mxVerifiedCount = 0;
  let sentCount = 0;
  let bouncedCount = 0;
  let humanClicksCount = 0;
  let clubJaqkDemosCount = 0;
  let roiModelsCount = 0;
  let repliesCount = 0;
  let trialsCount = 0;
  const vertWins = {};
  const variantStats = { a: { sent: 0, wins: 0 }, b: { sent: 0, wins: 0 }, c: { sent: 0, wins: 0 } };

  for (const r of queueRows) {
    if (!r || typeof r !== 'object') continue;
    const st = String(r.outreach_status || '').trim().toLowerCase();
    const meta =
      r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata)
        ? r.metadata
        : {};
    if (r.mx_verified_at) mxVerifiedCount += 1;
    const wasSent =
      !['skipped', 'failed', 'queued', 'sending'].includes(st) &&
      (r.touch1_sent_at != null || st === 'bounced');
    if (wasSent) sentCount += 1;
    if (st === 'bounced') bouncedCount += 1;
    const hasClick = Number(r.human_click_count || 0) > 0;
    if (hasClick) humanClicksCount += 1;
    if (r.demo_launched_at) clubJaqkDemosCount += 1;
    if (
      meta.roi_calculated_at ||
      meta.roiCalculatedAt ||
      Number(meta.roi_annual_savings_dollars ?? meta.modeledAnnualSavingsDollars ?? 0) > 0
    ) {
      roiModelsCount += 1;
    }
    const hasReply = Boolean(r.replied_at) || st === 'replied';
    if (hasReply) repliesCount += 1;
    const hasTrial = Boolean(r.trial_provisioned_at) || st === 'converted' || st === 'claimed';
    if (hasTrial) trialsCount += 1;

    const vert = String(r.vertical || 'poker_clubs').trim().toLowerCase() || 'poker_clubs';
    vertWins[vert] =
      (vertWins[vert] || 0) +
      (hasTrial ? 5 : 0) +
      (hasReply ? 3 : 0) +
      (r.demo_launched_at ? 2 : 0) +
      (hasClick ? 1 : 0);

    const v = String(r.subject_variant || '').trim().toLowerCase();
    if (variantStats[v] && wasSent) {
      variantStats[v].sent += 1;
      if (hasClick || r.demo_launched_at || hasReply || hasTrial) {
        variantStats[v].wins += 1;
      }
    }
  }

  const scrapedCount = Math.max(queueRows.length, venuesCrawled + seriesCrawled);
  const topVertical =
    Object.keys(vertWins).sort((a, b) => vertWins[b] - vertWins[a])[0] || 'poker_clubs';
  const topSubjectVariant =
    ['a', 'b', 'c'].sort((x, y) => {
      const rx = (variantStats[x].wins + 1) / (variantStats[x].sent + 3);
      const ry = (variantStats[y].wins + 1) / (variantStats[y].sent + 3);
      return ry - rx;
    })[0] || 'a';

  const mrrAttribution = await computeClosedLoopMrrAttribution(supabase).catch(() => ({
    activeDollarTrialsCount: 0,
    activePaidRoomsCount: 0,
    attributedMrrCents: 0,
    attributedArrCents: 0,
    byVertical: {},
    bySubjectVariant: {
      a: { activeDollarTrialsCount: 0, activePaidRoomsCount: 0, attributedMrrCents: 0, attributedArrCents: 0 },
      b: { activeDollarTrialsCount: 0, activePaidRoomsCount: 0, attributedMrrCents: 0, attributedArrCents: 0 },
      c: { activeDollarTrialsCount: 0, activePaidRoomsCount: 0, attributedMrrCents: 0, attributedArrCents: 0 },
    },
  }));
  const mrrDollarsFormatted = `$${(Number(mrrAttribution.attributedMrrCents || 0) / 100).toFixed(2)}`;
  const summaryLine = `Scraped: ${scrapedCount} -> MX Verified: ${mxVerifiedCount} -> Sent: ${sentCount} -> Bounced: ${bouncedCount} -> Human Clicks: ${humanClicksCount} -> Club JAQK Demos: ${clubJaqkDemosCount} -> ROI Models: ${roiModelsCount} -> Replies: ${repliesCount} -> Trials: ${trialsCount} | $1 Trials: ${mrrAttribution.activeDollarTrialsCount} | Paid Rooms: ${mrrAttribution.activePaidRoomsCount} (${mrrDollarsFormatted} MRR) | Top Vertical: ${topVertical} | Top Subject Variant: ${topSubjectVariant.toUpperCase()}`;

  return {
    sinceIso: since7dIso,
    scrapedCount,
    mxVerifiedCount,
    sentCount,
    bouncedCount,
    humanClicksCount,
    clubJaqkDemosCount,
    roiModelsCount,
    repliesCount,
    trialsCount,
    topVertical,
    topSubjectVariant,
    mrrAttribution,
    summaryLine,
  };
}

/**
 * Self-Healing Growth Pipeline Watchdog & Weekly Executive Scorecard (`runGrowthPipelineWatchdog`):
 *   1. Detects `0` outreach emails sent in trailing 18h while `queued >= 10` (and self-heals stuck `'sending'` claims >30m old).
 *   2. Detects circuit breaker in `paused_high_bounce`.
 *   3. Verifies `outreach.smarter.poker` (and configured pool) + `mail.smarter.poker` SPF/DMARC via `checkBulkMailDnsForDomain`.
 *   4. Detects stale `growth-lead-harvester` (>3h) or `jaqk-demo-heartbeat` (>2h, self-healing Club JAQK heartbeat).
 *   5. Alerts `OWNER_USER_ID` ONLY on real anomalies (deduped 1 per 12h).
 *   6. On Sundays (or `scorecard === true`), builds & delivers the Weekly Executive Funnel P&L Scorecard.
 */
export async function runGrowthPipelineWatchdog(
  supabase,
  {
    dryRun = false,
    scorecard = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
    env = process.env,
    skipDnsNetworkCheck = false,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'Database Service Unavailable', anomalies: [] };
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();
  const since18hIso = new Date(nowMs - 18 * 60 * 60 * 1000).toISOString();
  const since12hIso = new Date(nowMs - 12 * 60 * 60 * 1000).toISOString();
  const since7dIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
  const staleSendingCutoffIso = new Date(nowMs - 30 * 60 * 1000).toISOString();

  // Self-heal orphaned `'sending'` rows older than 30m back to `'queued'`
  let healedStuckSendingCount = 0;
  if (!dryRun) {
    try {
      const { data: stuckRows } = await supabase
        .from('growth_auto_outreach_queue')
        .select('id, updated_at')
        .eq('outreach_status', 'sending')
        .lte('updated_at', staleSendingCutoffIso)
        .limit(25);
      const validStuck = (Array.isArray(stuckRows) ? stuckRows : []).filter(
        (r) => r?.id && (!r.updated_at || String(r.updated_at) <= staleSendingCutoffIso)
      );
      for (const sRow of validStuck) {
        const { error: healErr } = await supabase
          .from('growth_auto_outreach_queue')
          .update({
            outreach_status: 'queued',
            last_error: 'watchdog_recovered_stale_sending_lock',
            updated_at: nowIso,
          })
          .eq('id', sRow.id)
          .eq('outreach_status', 'sending')
          .select('id');
        if (!healErr) healedStuckSendingCount += 1;
      }
    } catch {
      /* non-fatal self-heal */
    }
  }

  const [queuedRes, sent18hT1Res, sent18hT2Res, trailing7dRes, cronHealthRes] = await Promise.all([
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, outreach_status, prospect_email, metadata')
        .eq('outreach_status', 'queued')
        .limit(100)
    ).catch(() => ({ data: [] })),
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, touch1_sent_at, outreach_status')
        .gte('touch1_sent_at', since18hIso)
        .limit(50)
    ).catch(() => ({ data: [] })),
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, touch2_sent_at, outreach_status')
        .gte('touch2_sent_at', since18hIso)
        .limit(50)
    ).catch(() => ({ data: [] })),
    Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select('id, outreach_status, touch1_sent_at, updated_at, metadata')
        .gte('touch1_sent_at', since7dIso)
        .limit(500)
    ).catch(() => ({ data: [] })),
    Promise.resolve(
      supabase
        .from('cron_health_log')
        .select('cron_name, last_run_at, last_status, error_message')
        // in-list: bounded 2 monitored growth cron heartbeats
        .in('cron_name', ['growth-lead-harvester', 'jaqk-demo-heartbeat'])
        .limit(10)
    ).catch(() => ({ data: [] })),
  ]);

  const queuedCount = (Array.isArray(queuedRes?.data) ? queuedRes.data : []).filter(
    // Drafts waiting for the owner are not a stalled queue.
    (r) => String(r?.outreach_status || 'queued').toLowerCase() === 'queued' && ownerApproved(r, 1)
  ).length;
  const sent18hT1 = (Array.isArray(sent18hT1Res?.data) ? sent18hT1Res.data : []).filter(
    (r) =>
      r?.touch1_sent_at &&
      String(r.touch1_sent_at) >= since18hIso &&
      !['skipped', 'failed', 'queued', 'sending'].includes(
        String(r.outreach_status || '').toLowerCase()
      )
  ).length;
  const sent18hT2 = (Array.isArray(sent18hT2Res?.data) ? sent18hT2Res.data : []).filter(
    (r) =>
      r?.touch2_sent_at &&
      String(r.touch2_sent_at) >= since18hIso &&
      !['skipped', 'failed', 'queued', 'sending'].includes(
        String(r.outreach_status || '').toLowerCase()
      )
  ).length;
  const sentLast18h = sent18hT1 + sent18hT2;

  const trailing7dRows = (Array.isArray(trailing7dRes?.data) ? trailing7dRes.data : []).filter(
    (r) => r?.touch1_sent_at != null && String(r.touch1_sent_at) >= since7dIso
  );
  const deliverabilityCircuit = evaluateOutreachDeliverabilityCircuitBreaker(trailing7dRows, 90, {
    referenceDate: refDate,
  });

  const anomalies = [];

  if (sentLast18h === 0 && queuedCount >= 10) {
    anomalies.push({
      code: 'outreach_zero_sends_18h',
      detail: `0 outreach emails sent in trailing 18h while ${queuedCount} prospects are queued`,
    });
  }

  if (deliverabilityCircuit.state === 'paused_high_bounce') {
    anomalies.push({
      code: 'circuit_breaker_paused_high_bounce',
      detail: `Circuit breaker in paused_high_bounce (${deliverabilityCircuit.bounced7d}/${deliverabilityCircuit.sent7d} = ${(
        deliverabilityCircuit.bounceRate * 100
      ).toFixed(1)}%, ${deliverabilityCircuit.bounces24h} bounce(s) in 24h)`,
    });
  }

  // DNS MX/SPF/DMARC alignment check for mail.smarter.poker & outreach.smarter.poker
  const dnsChecks = [];
  if (!skipDnsNetworkCheck && typeof fetchImpl === 'function') {
    const outreachDomains = listOutreachSendingDomains(env);
    const mailDns = await checkBulkMailDnsForDomain('smarter.poker', fetchImpl, [
      'bounce.mail.smarter.poker',
      'send.mail.smarter.poker',
    ]).catch((err) => ({ ok: true, severity: 'warn', detail: String(err?.message || err) }));
    dnsChecks.push({ domain: 'mail.smarter.poker', ...mailDns });
    if (
      mailDns?.severity === 'warn' &&
      !/lookup failed|aborted|timed?\s*out|fetch/i.test(String(mailDns.detail || ''))
    ) {
      anomalies.push({
        code: 'dns_alignment_warning_mail',
        detail: mailDns.detail || 'mail.smarter.poker Return-Path SPF/DMARC warning',
      });
    }

    for (const outDom of outreachDomains.slice(0, 4)) {
      const outDns = await checkBulkMailDnsForDomain('smarter.poker', fetchImpl, [
        `send.${outDom}`,
        `bounce.${outDom}`,
        outDom,
      ]).catch((err) => ({ ok: true, severity: 'warn', detail: String(err?.message || err) }));
      dnsChecks.push({ domain: outDom, ...outDns });
      if (
        outDns?.severity === 'warn' &&
        !/lookup failed|aborted|timed?\s*out|fetch/i.test(String(outDns.detail || ''))
      ) {
        anomalies.push({
          code: 'dns_alignment_warning_outreach',
          detail: `${outDom}: ${outDns.detail || 'SPF/DMARC warning'}`,
        });
      }
    }
  }

  // Stale cron heartbeat checks (>3h growth-lead-harvester, >2h jaqk-demo-heartbeat)
  const cronRows = Array.isArray(cronHealthRes?.data) ? cronHealthRes.data : [];
  const harvesterRow = cronRows.find((r) => r?.cron_name === 'growth-lead-harvester') || null;
  const jaqkRow = cronRows.find((r) => r?.cron_name === 'jaqk-demo-heartbeat') || null;
  let jaqkSelfHealed = false;

  if (harvesterRow?.last_run_at) {
    const ageMs = nowMs - Date.parse(String(harvesterRow.last_run_at));
    if (Number.isFinite(ageMs) && ageMs > 3 * 60 * 60 * 1000) {
      anomalies.push({
        code: 'stale_growth_lead_harvester',
        detail: `growth-lead-harvester stale (${(ageMs / 3_600_000).toFixed(1)}h > 3h)`,
      });
    }
  }
  if (jaqkRow?.last_run_at) {
    const ageMs = nowMs - Date.parse(String(jaqkRow.last_run_at));
    if (Number.isFinite(ageMs) && ageMs > 2 * 60 * 60 * 1000) {
      anomalies.push({
        code: 'stale_jaqk_demo_heartbeat',
        detail: `jaqk-demo-heartbeat stale (${(ageMs / 3_600_000).toFixed(1)}h > 2h)`,
      });
      if (!dryRun) {
        const healStartedMs = Date.now();
        const healRes = await runClubJaqk24x7FloorHeartbeatFromHub(supabase).catch(() => null);
        jaqkSelfHealed = Boolean(healRes?.ok);
        if (jaqkSelfHealed) {
          try {
            const q = supabase.from('cron_health_log');
            if (q && typeof q.upsert === 'function') {
              const healIso = new Date().toISOString();
              const healDurationMs = Math.max(0, Date.now() - healStartedMs);
              const ups = q.upsert(
                {
                  cron_name: 'jaqk-demo-heartbeat',
                  last_run_at: healIso,
                  last_status: 'success',
                  last_duration_ms: healDurationMs,
                  error_message: null,
                  metadata: {
                    mode: 'watchdog_self_heal',
                    recordedAt: healIso,
                    durationMs: healDurationMs,
                    selfHealedBy: 'growth-pipeline-watchdog',
                    venueId: healRes?.venueId || 1996,
                    runningCashGames: Number(
                      healRes?.runningCashGamesCount ?? healRes?.runningCashGames ?? 0
                    ),
                    tournamentsMaintained: Number(
                      healRes?.tournamentsMaintained ?? healRes?.runningTournamentsCount ?? 0
                    ),
                  },
                },
                { onConflict: 'cron_name' }
              );
              const op = ups && typeof ups.select === 'function' ? ups.select('cron_name') : ups;
              await Promise.resolve(op).catch(() => null);
            }
          } catch {
            /* fail-open cron_health_log update */
          }
        }
      }
    }
  }

  let ownerAlertSent = false;
  if (!dryRun && anomalies.length > 0) {
    try {
      const { data: recentAlerts, error: readAlertErr } = await supabase
        .from('notifications')
        .select('id, created_at, data')
        .eq('user_id', OWNER_USER_ID)
        .eq('type', 'system')
        .gte('created_at', since12hIso)
        .limit(20);
      const alreadyAlerted12h =
        !readAlertErr &&
        Array.isArray(recentAlerts) &&
        recentAlerts.some(
          (n) =>
            n?.data?.kind === 'growth_pipeline_watchdog_alert' &&
            (!n.created_at || String(n.created_at) >= since12hIso)
        );
      if (!alreadyAlerted12h) {
        const notifyRes = await deliverOwnerNotification(
          supabase,
          {
            userId: OWNER_USER_ID,
            type: 'system',
            title: `Growth Pipeline Watchdog: ${anomalies.length} Anomaly${anomalies.length === 1 ? '' : 'ies'} Detected`,
            body: anomalies
              .map((a) => a.detail)
              .join(' | ')
              .slice(0, 480),
            url: '/admin/growth-leads?tab=outreach',
            tag: `growth-watchdog-${nowIso.slice(0, 13)}`,
            data: {
              kind: 'growth_pipeline_watchdog_alert',
              anomaliesCount: anomalies.length,
              anomalyCodes: anomalies.map((a) => a.code),
              queuedCount,
              sentLast18h,
            },
          },
          notifyFn
        );
        ownerAlertSent = Boolean(notifyRes?.ok);
      }
    } catch {
      /* non-fatal owner watchdog alert */
    }
  }

  const ctParts = getChicagoCalendarParts(refDate);
  const isSundayCt = getChicagoWeekdayShort(refDate) === 'Sun';
  const shouldBuildScorecard = Boolean(scorecard || isSundayCt);
  let weeklyScorecard = null;
  let scorecardDelivered = false;

  if (shouldBuildScorecard) {
    weeklyScorecard = await buildWeeklyExecutiveFunnelScorecard(supabase, {
      referenceDate: refDate,
    });
    if (!dryRun) {
      const scorecardKey = `weekly-scorecard-${ctParts.isoDate}`;
      let alreadySentScorecard = false;
      if (!scorecard) {
        try {
          const { data: existingSc } = await supabase
            .from('notifications')
            .select('id, data')
            .eq('user_id', OWNER_USER_ID)
            .eq('data->>weeklyScorecardKey', scorecardKey)
            .limit(1);
          alreadySentScorecard = Array.isArray(existingSc) && existingSc.length > 0;
        } catch {
          alreadySentScorecard = false;
        }
      }
      if (!alreadySentScorecard) {
        const scNotify = await deliverOwnerNotification(
          supabase,
          {
            userId: OWNER_USER_ID,
            type: 'system',
            title: `Weekly Growth Funnel Scorecard (${ctParts.isoDate})`,
            body: weeklyScorecard.summaryLine.slice(0, 480),
            url: '/admin/growth-leads?tab=outreach',
            tag: `growth-${scorecardKey}`,
            data: {
              kind: 'growth_weekly_executive_scorecard',
              weeklyScorecardKey: scorecardKey,
              ...weeklyScorecard,
            },
          },
          notifyFn
        );
        scorecardDelivered = Boolean(scNotify?.ok);
      }
    }
  }

  return {
    ok: true,
    dryRun,
    healthy: anomalies.length === 0,
    queuedCount,
    sentLast18h,
    healedStuckSendingCount,
    jaqkSelfHealed,
    deliverabilityCircuit,
    dnsChecks,
    anomalies,
    ownerAlertSent,
    weeklyScorecard,
    ...(weeklyScorecard?.mrrAttribution ? { mrrAttribution: weeklyScorecard.mrrAttribution } : {}),
    scorecardDelivered,
  };
}

function escapeXmlSpeech(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function getCentralHourForWhisper(nowDate = new Date()) {
  const targetDate =
    nowDate && typeof nowDate.getTime === 'function' ? nowDate : new Date(nowDate || Date.now());
  try {
    const raw = new Intl.DateTimeFormat('en-US', {
      timeZone: CHICAGO_TIMEZONE,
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
  const hour = getCentralHourForWhisper(nowDate);
  return hour >= 9 && hour <= 20;
}

export async function initiateTwilioWhisperBridgeCall({
  organizationName,
  prospectPhoneE164,
  tables = null,
  env = process.env,
  nowDate = new Date(),
  fetchImpl = globalThis.fetch,
} = {}) {
  const accountSid = String(env?.TWILIO_ACCOUNT_SID || '').trim();
  const authToken = String(env?.TWILIO_AUTH_TOKEN || '').trim();
  const fromNumber = String(env?.TWILIO_FROM_NUMBER || '').trim();
  const ownerPhone = String(env?.OWNER_ALERT_PHONE_E164 || '').trim();

  if (
    !accountSid ||
    !authToken ||
    !fromNumber ||
    !ownerPhone ||
    !/^\+[1-9]\d{9,14}$/.test(prospectPhoneE164 || '') ||
    !/^\+[1-9]\d{9,14}$/.test(ownerPhone) ||
    typeof fetchImpl !== 'function'
  ) {
    return { initiated: false, reason: 'not_configured' };
  }

  if (!isCentralWhisperWindowOpen(nowDate)) {
    return { initiated: false, reason: 'outside_central_window' };
  }

  const safeOrgSpeech = escapeXmlSpeech(
    String(organizationName || 'a prospective poker room')
      .replace(/[^a-zA-Z0-9 .,'&-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'a prospective poker room'
  );
  const tablesSpeech =
    Number.isFinite(Number(tables)) && Number(tables) > 0
      ? `, ${Math.round(Number(tables))} tables`
      : '';
  const twiml = `<Response><Say>Smarter Poker hot callback for ${safeOrgSpeech}${tablesSpeech}. Connecting now.</Say><Dial>${prospectPhoneE164}</Dial></Response>`;

  const form = new URLSearchParams();
  form.set('To', ownerPhone);
  form.set('From', fromNumber);
  form.set('Twiml', twiml);

  const authHeader = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`;
  try {
    const resp = await fetchImpl(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Calls.json`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(4000),
      }
    );
    return { initiated: Boolean(resp && resp.ok), status: resp?.status || 0 };
  } catch {
    return { initiated: false, reason: 'twilio_timeout_or_error' };
  }
}

export async function notifyOwnerHotSetupAction(
  adm,
  {
    title,
    message,
    link = '/admin/growth-leads?tab=captured',
    data = {},
    leadRow = null,
    reason = 'hot_setup_action',
    notifyFn = null,
    demoRequest = null,
  } = {}
) {
  if (!adm || typeof adm.from !== 'function') return { ok: false };
  const cleanTitle = String(title || 'Hot Setup Callback Requested').slice(0, 120);
  const cleanBody = String(message || '').slice(0, 480);
  const bell = await deliverOwnerNotification(
    adm,
    {
      userId: OWNER_USER_ID,
      type: 'system',
      title: cleanTitle,
      body: cleanBody,
      url: link,
      tag: `growth-hot-setup-${reason}-${Date.now()}`,
      data: {
        kind: 'growth_owner_hot_setup',
        reason,
        ...data,
      },
    },
    notifyFn
  );
  let more = null;
  if (leadRow && typeof notifyOwnerOnHighValueLead === 'function' && !isSyntheticGrowthRecord(leadRow)) {
    more = await Promise.resolve(
      notifyOwnerOnHighValueLead(adm, leadRow, {
        reason,
        demoRequest,
        // The bell for this request has just been rung; the email and text follow here.
        ...(demoRequest ? { notifyFn: async () => ({ ok: false }) } : {}),
      })
    ).catch(() => null);
  }
  // What actually went out, so a request whose notice failed can be shown as such.
  return {
    ok: true,
    alerted: true,
    bellOk: Boolean(bell?.ok || more?.bellOk),
    emailSent: Boolean(more?.emailSent),
    smsSent: Boolean(more?.smsSent),
  };
}

export async function dispatchSetupCallBookingReceipt({
  toEmail,
  contactKey,
  organizationName,
  preferredSlot,
  timezone = '',
  slotIso = '',
  jaqkDemoUrl = '',
  icsContent = '',
  icsFilename = 'smarter-poker-club-commander-setup-call.ics',
  fetchImpl = globalThis.fetch,
} = {}) {
  const cleanTo = String(toEmail || '').trim().toLowerCase();
  const cleanOrg = String(organizationName || 'Your Poker Room').trim().slice(0, 140);
  const cleanSlot = String(preferredSlot || '').trim().slice(0, 120);
  const cleanTz = String(timezone || '').trim().slice(0, 64);
  if (!cleanTo || !cleanTo.includes('@') || !cleanSlot) {
    return { sent: false };
  }
  const slotWithTz =
    cleanTz && !cleanSlot.includes(cleanTz) ? `${cleanSlot} (${cleanTz})` : cleanSlot;
  const resolvedJaqkUrl =
    typeof jaqkDemoUrl === 'string' && /^https:\/\//i.test(jaqkDemoUrl.trim())
      ? jaqkDemoUrl.trim()
      : `https://commander.smarter.poker/commander/tables?demo=jaqk&fast=1&role=owner&org=${encodeURIComponent(cleanOrg)}`;
  const safeOrgHtml = escapeXmlSpeech(cleanOrg);
  const safeSlotHtml = escapeXmlSpeech(slotWithTz);
  const safeJaqkHtml = escapeXmlSpeech(resolvedJaqkUrl);
  const safePostalHtml = escapeXmlSpeech(FOOTER_POSTAL_LINE);
  const cleanIcs = typeof icsContent === 'string' && icsContent.trim() ? icsContent : '';
  const attachments = cleanIcs
    ? [
        {
          filename: String(icsFilename || 'smarter-poker-club-commander-setup-call.ics').trim(),
          content: Buffer.from(cleanIcs, 'utf8').toString('base64'),
          content_type: 'text/calendar; charset=utf-8; method=PUBLISH',
        },
      ]
    : null;
  const idempotencyKey = `setup-call-${String(contactKey || cleanTo)}-${(slotIso || cleanSlot)
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .slice(0, 48)}`;
  try {
    const mailRes = await sendTransactionalEmail({
      to: cleanTo,
      subject: `Confirmed: 15-Minute Club Commander Setup Call For ${cleanOrg}`,
      text: [
        `Your 15-Minute Club Commander Live Floor Setup Call For ${cleanOrg} Is Confirmed.`,
        `Confirmed Window: ${slotWithTz}.`,
        cleanIcs
          ? 'Your Calendar Invite (.ics) Is Attached To This Confirmation.'
          : 'Add This 15-Minute Setup Window To Your Calendar.',
        '',
        `Explore Your Personalized 24/7 Live Club JAQK Floor While You Wait: ${resolvedJaqkUrl}`,
        '',
        FOOTER_POSTAL_LINE,
      ].join('\n'),
      html: `<div style="background:#060d1a;color:#f8fafc;padding:24px;font-family:sans-serif;border:1px solid #1d4ed8;"><h2 style="margin:0 0 10px;color:#5cc8fb;">15-Minute Club Commander Setup Call Confirmed</h2><p style="margin:0 0 12px;color:#cbd5e1;">Room: <strong>${safeOrgHtml}</strong><br/>Confirmed Window: <strong>${safeSlotHtml}</strong><br/>Duration: <strong>15 Minutes</strong></p><p style="margin:0 0 14px;"><a href="${safeJaqkHtml}" style="color:#38bdf8;font-weight:700;">Open Personalized 24/7 Live Club JAQK Floor Preview</a></p><p style="font-size:12px;color:#94a3b8;margin:0;">${safePostalHtml}</p></div>`,
      idempotencyKey,
      ...(attachments ? { attachments } : {}),
      fetchImpl,
    });
    return { sent: Boolean(mailRes && mailRes.ok !== false) };
  } catch {
    return { sent: false };
  }
}

// ============================================================================
// PHASE 19: Canonical Outreach Touch Fingerprinting, Closed-Loop Stripe MRR
// Attribution, Player-to-Host Clock Bounty Verification, $1-Trial-to-Paid
// Retention Autopilot, & Zero-Residue Pre-Market Self-Test.
// ============================================================================

/**
 * Computes exact Touch 1/2/3 `emailFingerprint` hashes for an outreach queue row
 * using the exact canonical template builder and personalization inputs that
 * `runAutonomousLeadOutreachAndFollowups` evaluates before calling `ownerApproved`.
 */
export async function computeOutreachTouchFingerprintsForRow(
  supabase,
  row,
  { referenceDate = new Date(), trailing7dRows = null } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const cleanEmail = String(row?.prospect_email || '')
    .trim()
    .toLowerCase();
  const meta =
    row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? row.metadata
      : {};

  let venuePers = null;
  if (supabase && typeof supabase.from === 'function' && Number(row?.venue_id) > 0) {
    const venueMap = await loadVenueTournamentAndStakesPersonalization(supabase, [
      Number(row.venue_id),
    ]).catch(() => new Map());
    venuePers = venueMap?.get?.(Number(row.venue_id)) || null;
  }

  let localDemand = 0;
  if (supabase && typeof supabase.from === 'function' && (row?.city || row?.state)) {
    const demandMap = await loadMetroPlayerDemandCounts(supabase, [
      { city: row.city || null, state: row.state || null },
    ]).catch(() => null);
    if (demandMap && typeof demandMap.resolveCount === 'function') {
      localDemand = demandMap.resolveCount(row.city, row.state);
    }
  }

  let recentRows = Array.isArray(trailing7dRows) ? trailing7dRows : [];
  if (!Array.isArray(trailing7dRows) && supabase && typeof supabase.from === 'function') {
    const since7dIso = new Date(refDate.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const res7d = await Promise.resolve(
      supabase
        .from('growth_auto_outreach_queue')
        .select(
          'id, outreach_status, subject_variant, touch1_sent_at, human_click_count, demo_launched_at, trial_provisioned_at, replied_at, metadata'
        )
        .gte('touch1_sent_at', since7dIso)
        .limit(200)
    ).catch(() => ({ data: [] }));
    recentRows = (Array.isArray(res7d?.data) ? res7d.data : []).filter(
      (r) =>
        r?.touch1_sent_at != null &&
        String(r.touch1_sent_at) >= since7dIso &&
        !['skipped', 'failed', 'queued', 'sending'].includes(
          String(r.outreach_status || '').toLowerCase()
        )
    );
  }

  const lockedSubjectVariant =
    row?.subject_variant ||
    meta.subjectVariant ||
    selectOutreachSubjectVariantBandit(recentRows, `${row?.id}:${cleanEmail}`);

  const unsubUrl = buildGrowthUnsubscribeUrl(`email:${cleanEmail}`, `email:${cleanEmail}`);
  const touches = [1, 2, 3];
  const fingerprints = [];
  const previews = {};

  for (const touchNumber of touches) {
    let content = null;
    if (meta.claim) {
      content = buildClaimInvitationEmail(
        { ...row, prospect_email: cleanEmail },
        {
          touchNumber,
          link: `${SITE_ORIGIN}/claim`,
          unsubUrl,
          postalLine: FOOTER_POSTAL_LINE,
        }
      );
    } else {
      content = buildAutonomousProspectOutreachEmail(
        { ...row, prospect_email: cleanEmail },
        {
          touchNumber,
          unsubUrl,
          featuredTournamentLabel: venuePers?.featuredTournamentLabel || null,
          cashStakesLabel: venuePers?.cashStakesLabel || null,
          pokerTables: venuePers?.pokerTables ?? meta.pokerTables ?? null,
          localPlayerDemandCount: localDemand >= 3 ? localDemand : 0,
          demoSurfacesExplored: row?.demo_surfaces_explored || [],
          subjectVariant: touchNumber === 1 ? lockedSubjectVariant : null,
          referenceDate: refDate,
        }
      );
    }
    const fp = emailFingerprint(content);
    fingerprints.push(fp);
    previews[`touch${touchNumber}`] = {
      subject: content.subject,
      fingerprint: fp,
    };
  }

  return {
    recipient: cleanEmail,
    touches,
    fingerprints,
    subjectVariant: lockedSubjectVariant,
    previews,
  };
}

function normalizeAttributionOrgMatchKey(rawName) {
  const clean = String(rawName || '')
    .trim()
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, '')
    .replace(/\b(?:llc|inc|corp|ltd|the)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
  return clean.length >= 4 ? clean : '';
}

function resolveCommanderSubscriptionMrrCents(sub) {
  if (!sub || typeof sub !== 'object') return 0;
  const meta =
    sub.metadata && typeof sub.metadata === 'object' && !Array.isArray(sub.metadata)
      ? sub.metadata
      : {};
  const interval = String(sub.billing_interval || sub.interval || meta.interval || 'month')
    .trim()
    .toLowerCase();

  const rawCents =
    sub.mrr_cents ??
    sub.monthly_amount_cents ??
    sub.amount_cents ??
    sub.price_cents ??
    meta.mrrCents ??
    meta.amountCents ??
    null;
  if (rawCents !== null && rawCents !== undefined && Number.isFinite(Number(rawCents))) {
    const cents = Math.max(0, Math.round(Number(rawCents)));
    return interval === 'year' || interval === 'annual' ? Math.round(cents / 12) : cents;
  }

  const rawDollars =
    sub.mrr_dollars ??
    sub.monthly_price_dollars ??
    sub.monthly_price ??
    sub.mrr ??
    sub.amount_dollars ??
    meta.mrrDollars ??
    null;
  if (rawDollars !== null && rawDollars !== undefined && Number.isFinite(Number(rawDollars))) {
    const cents = Math.max(0, Math.round(Number(rawDollars) * 100));
    return interval === 'year' || interval === 'annual' ? Math.round(cents / 12) : cents;
  }

  const tier = String(sub.tier || sub.plan || sub.plan_id || meta.tier || '')
    .trim()
    .toLowerCase();
  if (tier.includes('charity')) return 19900;
  if (tier.includes('home')) return 9900;
  if (tier) return 39900;
  return 0;
}

/**
 * Closed-Loop Stripe MRR Attribution (`computeClosedLoopMrrAttribution`):
 * Joins `commander_subscriptions` (fail-open if empty or unavailable) against
 * `growth_auto_outreach_queue` and `growth_captured_leads` by `venue_id`,
 * normalized billing/owner email, or normalized `organization_name`.
 */
export async function computeClosedLoopMrrAttribution(
  supabase,
  { outreachRows = null, capturedRows = null } = {}
) {
  const makeBucket = () => ({
    activeDollarTrialsCount: 0,
    activePaidRoomsCount: 0,
    attributedMrrCents: 0,
    attributedArrCents: 0,
  });
  const emptyResult = {
    activeDollarTrialsCount: 0,
    activeTrialsCount: 0,
    activePaidRoomsCount: 0,
    paidRoomsCount: 0,
    attributedMrrCents: 0,
    attributedArrCents: 0,
    byVertical: {},
    bySubjectVariant: {
      a: makeBucket(),
      b: makeBucket(),
      c: makeBucket(),
    },
  };

  if (!supabase || typeof supabase.from !== 'function') {
    return emptyResult;
  }

  let subRows = [];
  try {
    const subRes = await Promise.resolve(
      supabase.from('commander_subscriptions').select('*').limit(1000)
    ).catch(() => ({ data: [], error: null }));
    if (subRes?.error || !Array.isArray(subRes?.data) || subRes.data.length === 0) {
      return emptyResult;
    }
    subRows = subRes.data;
  } catch {
    return emptyResult;
  }

  let qRows = Array.isArray(outreachRows) ? outreachRows : null;
  let cRows = Array.isArray(capturedRows) ? capturedRows : null;
  if (!qRows || !cRows) {
    const [qRes, cRes] = await Promise.all([
      qRows
        ? Promise.resolve({ data: qRows })
        : Promise.resolve(
            supabase
              .from('growth_auto_outreach_queue')
              .select(
                'id, prospect_email, alternate_emails, referred_email, organization_name, vertical, venue_id, provisioned_venue_id, subject_variant, state, metadata'
              )
              .limit(1500)
          ).catch(() => ({ data: [] })),
      cRows
        ? Promise.resolve({ data: cRows })
        : Promise.resolve(
            supabase
              .from('growth_captured_leads')
              .select('id, email, organization_name, display_name, vertical, state, tool_config')
              .limit(2000)
          ).catch(() => ({ data: [] })),
    ]);
    qRows = Array.isArray(qRes?.data) ? qRes.data : [];
    cRows = Array.isArray(cRes?.data) ? cRes.data : [];
  }

  const byVenueId = new Map();
  const byEmail = new Map();
  const byOrgKey = new Map();

  const registerAttributionSource = (entry) => {
    if (entry.venueId && !byVenueId.has(entry.venueId)) {
      byVenueId.set(entry.venueId, entry);
    }
    for (const em of entry.emails) {
      if (em && !byEmail.has(em)) byEmail.set(em, entry);
    }
    for (const ok of entry.orgKeys) {
      if (ok && !byOrgKey.has(ok)) byOrgKey.set(ok, entry);
    }
  };

  for (const q of qRows) {
    if (!q || typeof q !== 'object') continue;
    const meta =
      q.metadata && typeof q.metadata === 'object' && !Array.isArray(q.metadata) ? q.metadata : {};
    const rawVar = String(q.subject_variant || meta.subjectVariant || '')
      .trim()
      .toLowerCase();
    const subjectVariant = ['a', 'b', 'c'].includes(rawVar) ? rawVar : null;
    const vertical = String(q.vertical || 'poker_clubs').trim().toLowerCase() || 'poker_clubs';
    const emails = [
      q.prospect_email,
      q.referred_email,
      ...(Array.isArray(q.alternate_emails) ? q.alternate_emails : []),
    ]
      .map((e) => String(e || '').trim().toLowerCase())
      .filter((e) => e && e.includes('@'));
    const orgKeys = [
      normalizeAttributionOrgMatchKey(q.organization_name),
      normalizeOrganizationCooldownKey(q.organization_name, q.state || '').split('|')[0],
    ].filter(Boolean);
    const vIds = [Number(q.venue_id), Number(q.provisioned_venue_id)].filter(
      (n) => Number.isFinite(n) && n > 0
    );
    for (const vid of vIds.length > 0 ? vIds : [null]) {
      registerAttributionSource({
        source: 'outreach',
        venueId: vid,
        emails,
        orgKeys,
        vertical,
        subjectVariant,
      });
    }
  }

  for (const c of cRows) {
    if (!c || typeof c !== 'object') continue;
    const tc =
      c.tool_config && typeof c.tool_config === 'object' && !Array.isArray(c.tool_config)
        ? c.tool_config
        : {};
    const vertical =
      tc.verticalSubtype === 'creators'
        ? 'creators'
        : String(c.vertical || 'poker_clubs').trim().toLowerCase() || 'poker_clubs';
    const emails = [c.email]
      .map((e) => String(e || '').trim().toLowerCase())
      .filter((e) => e && e.includes('@'));
    const orgKeys = [
      normalizeAttributionOrgMatchKey(c.organization_name || c.display_name),
      normalizeOrganizationCooldownKey(c.organization_name || '', c.state || '').split('|')[0],
    ].filter(Boolean);
    const vidNum = Number(tc.matchedVenueId || c.venue_id || 0);
    registerAttributionSource({
      source: 'captured',
      venueId: Number.isFinite(vidNum) && vidNum > 0 ? vidNum : null,
      emails,
      orgKeys,
      vertical,
      subjectVariant: null,
    });
  }

  let activeDollarTrialsCount = 0;
  let activePaidRoomsCount = 0;
  let attributedMrrCents = 0;
  const byVertical = {};
  const bySubjectVariant = {
    a: makeBucket(),
    b: makeBucket(),
    c: makeBucket(),
  };

  for (const sub of subRows) {
    if (!sub || typeof sub !== 'object') continue;
    const meta =
      sub.metadata && typeof sub.metadata === 'object' && !Array.isArray(sub.metadata)
        ? sub.metadata
        : {};
    if (meta.isSyntheticProbe === true) continue;

    const status = String(sub.status || sub.subscription_status || '')
      .trim()
      .toLowerCase();
    if (!['trialing', 'trial', 'active'].includes(status)) continue;

    const subVid = Number(sub.venue_id || meta.venueId || 0);
    const subEmails = [
      sub.billing_email,
      sub.owner_email,
      sub.customer_email,
      sub.email,
      meta.billingEmail,
      meta.ownerEmail,
    ]
      .map((e) => String(e || '').trim().toLowerCase())
      .filter((e) => e && e.includes('@'));
    const subOrgName =
      sub.organization_name ||
      sub.billing_name ||
      sub.venue_name ||
      sub.club_name ||
      meta.organizationName ||
      '';
    const subOrgKeys = [
      normalizeAttributionOrgMatchKey(subOrgName),
      normalizeOrganizationCooldownKey(subOrgName, sub.state || meta.state || '').split('|')[0],
    ].filter(Boolean);

    const matched =
      (Number.isFinite(subVid) && subVid > 0 && byVenueId.get(subVid)) ||
      subEmails.map((em) => byEmail.get(em)).find(Boolean) ||
      subOrgKeys.map((ok) => byOrgKey.get(ok)).find(Boolean) ||
      null;

    if (!matched) continue;

    const resolvedMrrCents = resolveCommanderSubscriptionMrrCents(sub);
    const isDollarTrial =
      status === 'trialing' ||
      status === 'trial' ||
      sub.is_dollar_trial === true ||
      meta.isDollarTrial === true ||
      resolvedMrrCents === 100;

    const vertKey = matched.vertical || 'poker_clubs';
    if (!byVertical[vertKey]) byVertical[vertKey] = makeBucket();
    const variantKey =
      matched.subjectVariant ||
      (['a', 'b', 'c'].includes(String(meta.subjectVariant || '').trim().toLowerCase())
        ? String(meta.subjectVariant).trim().toLowerCase()
        : null);

    if (isDollarTrial) {
      activeDollarTrialsCount += 1;
      byVertical[vertKey].activeDollarTrialsCount += 1;
      if (variantKey && bySubjectVariant[variantKey]) {
        bySubjectVariant[variantKey].activeDollarTrialsCount += 1;
      }
    } else {
      activePaidRoomsCount += 1;
      attributedMrrCents += resolvedMrrCents;
      byVertical[vertKey].activePaidRoomsCount += 1;
      byVertical[vertKey].attributedMrrCents += resolvedMrrCents;
      byVertical[vertKey].attributedArrCents = byVertical[vertKey].attributedMrrCents * 12;
      if (variantKey && bySubjectVariant[variantKey]) {
        bySubjectVariant[variantKey].activePaidRoomsCount += 1;
        bySubjectVariant[variantKey].attributedMrrCents += resolvedMrrCents;
        bySubjectVariant[variantKey].attributedArrCents =
          bySubjectVariant[variantKey].attributedMrrCents * 12;
      }
    }
  }

  return {
    activeDollarTrialsCount,
    activeTrialsCount: activeDollarTrialsCount,
    activePaidRoomsCount,
    paidRoomsCount: activePaidRoomsCount,
    attributedMrrCents,
    attributedArrCents: attributedMrrCents * 12,
    byVertical,
    bySubjectVariant,
  };
}

/**
 * Player-to-Host Bounty Verification (`verifyPlayerToHostClockBounty`):
 * When a live clock created via `?ref_player=<userId>` reaches `>= 6` distinct
 * verified player check-ins (and `host !== referring player`), stamps
 * `tool_config.playerHostBountyVerifiedAt` idempotently on the host lead.
 */
export async function verifyPlayerToHostClockBounty(
  supabase,
  {
    tableCode = null,
    leadId = null,
    referringUserId = null,
    nowIso = new Date().toISOString(),
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, qualified: false, reason: 'db_unavailable' };
  }

  const cleanTableCode = tableCode ? String(tableCode).trim().toUpperCase() : null;
  const cleanLeadId = leadId ? String(leadId).trim() : null;
  const cleanReferrer = referringUserId ? String(referringUserId).trim() : null;
  const BOUNTY_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  const lookupProfileByIdOrHandle = async (identifier) => {
    const cleanId = String(identifier || '').trim();
    if (!cleanId) return null;
    try {
      if (BOUNTY_UUID_RE.test(cleanId)) {
        const { data: byId } = await supabase
          .from('profiles')
          .select('id, username, display_name, alias, email, phone')
          .eq('id', cleanId)
          .maybeSingle();
        if (byId?.id) return byId;
      }
      const lowerId = cleanId.toLowerCase();
      for (const col of ['username', 'display_name', 'alias']) {
        try {
          const q = supabase
            .from('profiles')
            .select('id, username, display_name, alias, email, phone');
          const res =
            typeof q.ilike === 'function'
              ? await q.ilike(col, cleanId.replace(/[%_\\]/g, '\\$&')).limit(5)
              : await q.eq(col, cleanId).limit(5);
          const hit = (Array.isArray(res?.data) ? res.data : []).find(
            (r) => r?.[col] && String(r[col]).trim().toLowerCase() === lowerId
          );
          if (hit?.id) return hit;
        } catch {
          /* continue to next column */
        }
      }
      // Fallback bounded scan for in-memory test mocks where `.eq` is case-sensitive and `.ilike` is absent
      const { data: fallbackRows } = await supabase
        .from('profiles')
        .select('id, username, display_name, alias, email, phone')
        .limit(200);
      const found = (Array.isArray(fallbackRows) ? fallbackRows : []).find((r) => {
        if (!r) return false;
        return [r.id, r.username, r.display_name, r.alias]
          .filter(Boolean)
          .some((v) => String(v).trim().toLowerCase() === lowerId);
      });
      return found || null;
    } catch {
      return null;
    }
  };

  let callerProfile = null;
  const callerAliasSet = new Set();
  if (cleanReferrer) {
    callerAliasSet.add(cleanReferrer.toLowerCase());
    callerProfile = await lookupProfileByIdOrHandle(cleanReferrer);
    if (callerProfile) {
      for (const val of [
        callerProfile.id,
        callerProfile.username,
        callerProfile.display_name,
        callerProfile.alias,
      ]) {
        if (val && String(val).trim()) {
          callerAliasSet.add(String(val).trim().toLowerCase());
        }
      }
    }
  }

  let candidateHosts = [];
  try {
    let q = supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, vertical, role_type, email, phone_e164, contact_key, converted_user_id, source_ref_code, tool_config, created_at'
      )
      .is('parent_table_code', null);
    if (cleanLeadId) q = q.eq('id', cleanLeadId);
    else if (cleanTableCode) q = q.eq('table_code', cleanTableCode);
    if (typeof q.order === 'function') {
      q = q.order('created_at', { ascending: false });
    }
    const res = await q.limit(500);
    candidateHosts = !res?.error && Array.isArray(res?.data) ? res.data : [];
  } catch {
    candidateHosts = [];
  }

  const extractRefPlayerFromHost = (row) => {
    const tc =
      row?.tool_config && typeof row.tool_config === 'object' && !Array.isArray(row.tool_config)
        ? row.tool_config
        : {};
    const direct =
      tc.refPlayer ||
      tc.ref_player ||
      tc.referringPlayerId ||
      tc.refPlayerUserId ||
      tc.ref_handle ||
      tc.refHandle ||
      (typeof row?.source_ref_code === 'string' && row.source_ref_code.startsWith('ref_player:')
        ? row.source_ref_code.slice('ref_player:'.length)
        : null);
    return direct ? String(direct).trim() : null;
  };

  let matchingHosts = candidateHosts.filter((row) => {
    const rowRef = extractRefPlayerFromHost(row);
    if (!rowRef) return false;
    if (cleanReferrer) {
      const tc =
        row?.tool_config && typeof row.tool_config === 'object' && !Array.isArray(row.tool_config)
          ? row.tool_config
          : {};
      const rowHandles = [rowRef, tc.ref_handle, tc.refHandle]
        .filter(Boolean)
        .map((v) => String(v).trim().toLowerCase());
      if (!rowHandles.some((h) => callerAliasSet.has(h))) return false;
    }
    return Boolean(row?.table_code);
  });

  if (matchingHosts.length === 0) {
    return {
      ok: true,
      qualified: false,
      verifiedCount: 0,
      reason: 'no_matching_referred_host_clock',
    };
  }

  const results = [];
  for (const hostRow of matchingHosts) {
    const refPlayerRaw = extractRefPlayerFromHost(hostRow);
    const tc =
      hostRow.tool_config &&
      typeof hostRow.tool_config === 'object' &&
      !Array.isArray(hostRow.tool_config)
        ? hostRow.tool_config
        : {};

    const refProf =
      callerProfile ||
      (await lookupProfileByIdOrHandle(refPlayerRaw)) ||
      (tc.ref_handle || tc.refHandle
        ? await lookupProfileByIdOrHandle(tc.ref_handle || tc.refHandle)
        : null);
    const resolvedUserId = String(refProf?.id || refPlayerRaw || '').trim();
    const refIdentityLowerSet = new Set(
      [
        resolvedUserId,
        refPlayerRaw,
        refProf?.id,
        refProf?.username,
        refProf?.display_name,
        refProf?.alias,
      ]
        .filter(Boolean)
        .map((v) => String(v).trim().toLowerCase())
    );

    // Self-referral guard: host !== referring player
    if (
      hostRow.converted_user_id &&
      refIdentityLowerSet.has(String(hostRow.converted_user_id).trim().toLowerCase())
    ) {
      results.push({
        hostLeadId: hostRow.id,
        tableCode: hostRow.table_code,
        qualified: false,
        reason: 'host_equals_referring_player',
      });
      continue;
    }

    const refProfileEmail = refProf?.email ? String(refProf.email).trim().toLowerCase() : '';
    const refProfilePhone = refProf?.phone ? normalizePhoneE164(refProf.phone) || '' : '';

    const hostEmail = String(hostRow.email || '').trim().toLowerCase();
    const hostPhone = normalizePhoneE164(hostRow.phone_e164 || '') || '';
    if (
      (hostEmail && refProfileEmail && hostEmail === refProfileEmail) ||
      (hostPhone && refProfilePhone && hostPhone === refProfilePhone)
    ) {
      results.push({
        hostLeadId: hostRow.id,
        tableCode: hostRow.table_code,
        qualified: false,
        reason: 'host_contact_matches_referring_player',
      });
      continue;
    }

    // Check if live clock exists (when growth_live_clocks has rows for this code or host clock exists)
    const [clockRes, checkInsRes] = await Promise.all([
      Promise.resolve(
        supabase
          .from('growth_live_clocks')
          .select('table_code')
          .eq('table_code', hostRow.table_code)
          .maybeSingle()
      ).catch(() => ({ data: null })),
      Promise.resolve(
        supabase
          .from('growth_captured_leads')
          .select(
            'id, contact_key, email, phone_e164, converted_user_id, seat_status, triage_status, tool_config'
          )
          .eq('parent_table_code', hostRow.table_code)
          .limit(200)
      ).catch(() => ({ data: [] })),
    ]);

    const hasLiveClockSignal = Boolean(
      clockRes?.data?.table_code || tc.liveClockCreatedAt || tc.clockProvisioned !== false
    );
    if (!hasLiveClockSignal) {
      results.push({
        hostLeadId: hostRow.id,
        tableCode: hostRow.table_code,
        qualified: false,
        reason: 'live_clock_not_created',
      });
      continue;
    }

    const distinctPlayers = new Set();
    for (const p of Array.isArray(checkInsRes?.data) ? checkInsRes.data : []) {
      if (!p || typeof p !== 'object') continue;
      if (p.seat_status === 'declined' || p.triage_status === 'suppressed') continue;
      if (p.tool_config?.isSyntheticProbe === true) continue;
      if (
        p.converted_user_id &&
        refIdentityLowerSet.has(String(p.converted_user_id).trim().toLowerCase())
      ) {
        continue;
      }
      if (
        hostRow.converted_user_id &&
        p.converted_user_id &&
        String(p.converted_user_id) === String(hostRow.converted_user_id)
      ) {
        continue;
      }

      const pEmail = String(p.email || '').trim().toLowerCase();
      const pPhone = normalizePhoneE164(p.phone_e164 || '') || '';
      if (pEmail && (pEmail === hostEmail || (refProfileEmail && pEmail === refProfileEmail))) {
        continue;
      }
      if (pPhone && (pPhone === hostPhone || (refProfilePhone && pPhone === refProfilePhone))) {
        continue;
      }

      const identityKey =
        (pPhone ? `phone:${pPhone}` : '') ||
        (pEmail && pEmail.includes('@') ? `email:${pEmail}` : '') ||
        (p.converted_user_id ? `user:${p.converted_user_id}` : '') ||
        (p.contact_key ? String(p.contact_key).trim().toLowerCase() : '');
      if (!identityKey) continue;
      distinctPlayers.add(identityKey);
    }

    if (distinctPlayers.size < 6) {
      results.push({
        hostLeadId: hostRow.id,
        tableCode: hostRow.table_code,
        qualified: false,
        distinctCheckInsCount: distinctPlayers.size,
        reason: 'insufficient_verified_checkins',
      });
      continue;
    }

    const ensureBountyRewardReceiptRow = async (verifiedStampIso) => {
      const rewardContactKey = `host_bounty_reward:${resolvedUserId}:${hostRow.table_code}`;
      try {
        const { data: existingRewardRows } = await Promise.resolve(
          supabase
            .from('growth_captured_leads')
            .select('id, table_code')
            .eq('vertical', 'online_players')
            .eq('contact_key', rewardContactKey)
            .limit(1)
        ).catch(() => ({ data: [] }));
        const existingReward = Array.isArray(existingRewardRows)
          ? existingRewardRows[0] || null
          : existingRewardRows || null;
        const rewardTokenHash = createHash('sha256')
          .update(`bounty_receipt:${rewardContactKey}`)
          .digest('hex');
        const rewardTableCode =
          existingReward?.table_code || generateTableCode('online_players');
        await Promise.resolve(
          supabase
            .from('growth_captured_leads')
            .upsert(
              {
                capture_token_hash: rewardTokenHash,
                table_code: rewardTableCode,
                vertical: 'online_players',
                role_type: toDbGrowthRoleType('online_player', 'online_players'),
                contact_key: rewardContactKey,
                ...(BOUNTY_UUID_RE.test(resolvedUserId)
                  ? { converted_user_id: resolvedUserId }
                  : {}),
                source_ref_code: `ref_player:${String(refPlayerRaw || resolvedUserId).slice(0, 48)}`,
                step_completed: 2,
                triage_status: 'converted',
                tool_config: {
                  bountyCredited: true,
                  tableCode: hostRow.table_code,
                  hostLeadId: hostRow.id,
                  referringUserId: resolvedUserId,
                  refPlayerRaw,
                  distinctCheckIns: distinctPlayers.size,
                  verifiedAt: verifiedStampIso,
                },
                updated_at: nowIso,
              },
              { onConflict: 'vertical,contact_key' }
            )
            .select('id')
        ).catch(() => null);
      } catch {
        /* non-fatal bounty receipt upsert */
      }
      return rewardContactKey;
    };

    if (tc.playerHostBountyVerifiedAt) {
      const rewardContactKey = await ensureBountyRewardReceiptRow(tc.playerHostBountyVerifiedAt);
      results.push({
        hostLeadId: hostRow.id,
        tableCode: hostRow.table_code,
        referringUserId: resolvedUserId,
        rewardContactKey,
        qualified: true,
        alreadyVerified: true,
        playerHostBountyVerifiedAt: tc.playerHostBountyVerifiedAt,
        distinctCheckInsCount: distinctPlayers.size,
      });
      continue;
    }

    const nextTc = {
      ...tc,
      playerHostBountyVerifiedAt: nowIso,
      playerHostBountyReferrerId: resolvedUserId,
      playerHostBountyDistinctPlayers: distinctPlayers.size,
    };

    await Promise.resolve(
      supabase
        .from('growth_captured_leads')
        .update({ tool_config: nextTc, updated_at: nowIso })
        .eq('id', hostRow.id)
        .select('id')
    ).catch(() => null);

    const rewardContactKey = await ensureBountyRewardReceiptRow(nowIso);

    results.push({
      hostLeadId: hostRow.id,
      tableCode: hostRow.table_code,
      referringUserId: resolvedUserId,
      rewardContactKey,
      qualified: true,
      alreadyVerified: false,
      playerHostBountyVerifiedAt: nowIso,
      distinctCheckInsCount: distinctPlayers.size,
    });
  }

  const primary = results.find((r) => r.qualified) || results[0];
  return {
    ok: true,
    qualified: results.some((r) => r.qualified),
    verifiedCount: results.filter((r) => r.qualified).length,
    ...primary,
    items: results,
  };
}

/**
 * $1-Trial-to-Paid Retention Autopilot (`runCommanderTrialRetentionAutopilot`):
 *  - Queries `commander_subscriptions` (fail-open).
 *  - Day-5 Stalled-Trial Rescue (`5..9` days after trial start, `0` live activity,
 *    not yet flagged): notifies owner (`tag: growth-trial-stalled-<id>`) and sends
 *    1 idempotent customer onboarding concierge email (`metadata.day5StalledRescueSentAt`)
 *    using `buildGrowthUnsubscribeUrl`.
 *  - Day-21 Executive Value Receipt (`21..26` days after trial start, `> 0` activity,
 *    not yet sent): computes quantified value scorecard (`playersSeated`, `smsAlertsSent`,
 *    `clockHoursRun`, `estimatedLegacyFeeSavingsDollars`) and sends 1 idempotent value
 *    receipt email (`metadata.day21ValueReceiptSentAt`) using `buildGrowthUnsubscribeUrl`.
 */
export async function runCommanderTrialRetentionAutopilot(
  supabase,
  {
    dryRun = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
  } = {}
) {
  const empty = {
    ok: true,
    dryRun: Boolean(dryRun),
    scannedCount: 0,
    day5CandidatesCount: 0,
    day21CandidatesCount: 0,
    day5StalledRescuesSent: 0,
    day21ValueReceiptsSent: 0,
    ownerAlertsSent: 0,
    items: [],
  };
  if (!supabase || typeof supabase.from !== 'function') {
    return empty;
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowMs = refDate.getTime();
  const nowIso = refDate.toISOString();

  let subRows = [];
  try {
    const res = await Promise.resolve(
      supabase.from('commander_subscriptions').select('*').limit(250)
    ).catch(() => ({ data: [], error: null }));
    if (res?.error || !Array.isArray(res?.data) || res.data.length === 0) {
      return empty;
    }
    subRows = res.data;
  } catch {
    return empty;
  }

  // Read existing retention receipts from growth_captured_leads (commander_subscriptions stays 100% read-only;
  // never insert direct notifications rows outside promoLimit / notify.js!)
  const sentDay5Ids = new Set();
  const sentDay21Ids = new Set();
  try {
    const receiptRes = await Promise.resolve(
      supabase
        .from('growth_captured_leads')
        .select('id, contact_key, tool_config')
        .eq('vertical', 'poker_clubs')
        .ilike('contact_key', 'trial_retention:%')
        .limit(500)
    ).catch(() => ({ data: [] }));
    for (const r of Array.isArray(receiptRes?.data) ? receiptRes.data : []) {
      const tc = r?.tool_config && typeof r.tool_config === 'object' ? r.tool_config : {};
      const sid = String(
        tc.subscriptionId || String(r?.contact_key || '').replace(/^trial_retention:/, '')
      ).trim();
      if (!sid) continue;
      if (tc.day5StalledRescueSentAt) sentDay5Ids.add(sid);
      if (tc.day21ValueReceiptSentAt) sentDay21Ids.add(sid);
    }
  } catch {
    // Fail-open on receipt scan
  }

  let day5CandidatesCount = 0;
  let day21CandidatesCount = 0;
  let day5StalledRescuesSent = 0;
  let day21ValueReceiptsSent = 0;
  let ownerAlertsSent = 0;
  const items = [];

  for (const sub of subRows) {
    if (!sub || typeof sub !== 'object' || !sub.id) continue;
    const meta =
      sub.metadata && typeof sub.metadata === 'object' && !Array.isArray(sub.metadata)
        ? sub.metadata
        : {};
    if (meta.isSyntheticProbe === true) continue;

    const status = String(sub.status || sub.subscription_status || 'trialing')
      .trim()
      .toLowerCase();
    const isEligibleTrial =
      status === 'trialing' ||
      status === 'trial' ||
      (status === 'active' &&
        (sub.is_dollar_trial === true ||
          meta.isDollarTrial === true ||
          Number(sub.amount_cents ?? sub.mrr_cents ?? 0) === 100 ||
          Boolean(sub.trial_ends_at && Date.parse(String(sub.trial_ends_at)) > nowMs)));
    if (!isEligibleTrial) continue;

    const rawStart =
      sub.trial_started_at ||
      sub.trial_start ||
      meta.trialStartedAt ||
      sub.current_period_start ||
      sub.created_at;
    const startMs = Date.parse(String(rawStart || ''));
    if (!Number.isFinite(startMs) || startMs > nowMs) continue;
    const elapsedDays = (nowMs - startMs) / 86_400_000;

    let cleanEmail = String(
      sub.owner_email ||
        sub.billing_email ||
        sub.customer_email ||
        sub.email ||
        meta.ownerEmail ||
        meta.billingEmail ||
        ''
    )
      .trim()
      .toLowerCase();
    let orgName = sanitizeDashes(
      String(
        sub.organization_name ||
          sub.billing_name ||
          sub.venue_name ||
          sub.club_name ||
          meta.organizationName ||
          ''
      ).trim()
    );
    let pokerTables = Math.round(
      Number(sub.poker_tables ?? sub.max_tables ?? sub.table_count ?? meta.pokerTables ?? 0) || 0
    );

    if ((!cleanEmail || !orgName) && Number(sub.venue_id) > 0) {
      const venueLookup = await Promise.resolve(
        supabase
          .from('poker_venues')
          .select('id, name, email, poker_tables')
          .eq('id', Number(sub.venue_id))
          .maybeSingle()
      ).catch(() => ({ data: null }));
      if (venueLookup?.data) {
        if (!cleanEmail && venueLookup.data.email) {
          cleanEmail = String(venueLookup.data.email).trim().toLowerCase();
        }
        if (!orgName && venueLookup.data.name) {
          orgName = sanitizeDashes(String(venueLookup.data.name).trim());
        }
        if (!pokerTables && Number(venueLookup.data.poker_tables) > 0) {
          pokerTables = Math.round(Number(venueLookup.data.poker_tables));
        }
      }
    }
    if (!orgName) orgName = 'Your Poker Room';
    if (pokerTables <= 0) pokerTables = 8;

    const playersSeated = Math.max(
      0,
      Math.round(Number(sub.players_seated ?? meta.playersSeated ?? 0) || 0)
    );
    const smsAlertsSent = Math.max(
      0,
      Math.round(Number(sub.sms_alerts_sent ?? sub.sms_used_this_month ?? meta.smsAlertsSent ?? 0) || 0)
    );
    const clockHoursRun = Math.max(
      0,
      Number(Number(sub.clock_hours_run ?? meta.clockHoursRun ?? 0).toFixed(1)) || 0
    );
    const liveActivityCount = Math.max(
      0,
      Number(sub.live_activity_count ?? meta.liveActivityCount ?? 0) || 0
    );
    const totalActivity = playersSeated + smsAlertsSent + clockHoursRun + liveActivityCount;
    const subIdKey = String(sub.id).trim();

    // 1) Day-5 Stalled-Trial Rescue (5..9 days after trial start, 0 live activity, not yet flagged)
    if (
      elapsedDays >= 5 &&
      elapsedDays <= 9 &&
      totalActivity === 0 &&
      !meta.day5StalledRescueSentAt &&
      !sentDay5Ids.has(subIdKey)
    ) {
      day5CandidatesCount += 1;
      if (dryRun) {
        items.push({
          subscriptionId: sub.id,
          stage: 'day5_stalled_rescue',
          organizationName: orgName,
          email: cleanEmail || null,
          dryRun: true,
        });
        continue;
      }

      const allowOwnerPushNow =
        typeof notifyFn === 'function' || isScheduledDigestWindowCt(refDate).allowed;
      const ownerBell = allowOwnerPushNow
        ? await deliverOwnerNotification(
            supabase,
            {
              userId: OWNER_USER_ID,
              type: 'system',
              title: `Stalled $1 Commander Trial (Day ${Math.floor(elapsedDays)}): ${orgName}`,
              body: `${orgName} started a trial ${Math.floor(elapsedDays)} days ago with 0 live floor activity${cleanEmail ? ` (${cleanEmail})` : ''}.`,
              url: '/admin/growth-leads?tab=outreach',
              tag: `growth-trial-stalled-${sub.id}`,
              data: {
                kind: 'growth_trial_stalled_day5',
                subscriptionId: sub.id,
                venueId: sub.venue_id ?? null,
                organizationName: orgName,
                elapsedDays: Number(elapsedDays.toFixed(1)),
              },
            },
            notifyFn
          )
        : { ok: false, deferredToDigestWindow: true };
      if (ownerBell?.ok) ownerAlertsSent += 1;

      let emailDelivered = false;
      if (cleanEmail && cleanEmail.includes('@') && !(await isContactSuppressed(supabase, cleanEmail, null))) {
        const unsubUrl = buildGrowthUnsubscribeUrl(`email:${cleanEmail}`, `email:${cleanEmail}`);
        const setupUrl = `${SITE_ORIGIN}/start/poker-club?book=1&org=${encodeURIComponent(orgName)}`;
        const demoUrl = `${SITE_ORIGIN}/commander/demo?org=${encodeURIComponent(orgName)}`;
        const subject = sanitizeDashes(
          `Can I load ${orgName}'s blind structures and waitlist tables for you?`
        );
        const text = sanitizeDashes(
          [
            `Hi ${orgName} Team,`,
            '',
            `I noticed your Club Commander trial is active, and wanted to offer 10 minutes of hands-on concierge setup so your staff does not have to build blind sheets or cash-game stakes from scratch.`,
            '',
            `Reply to this email with your daily tournament PDF or cash stakes (or pick a 10-minute setup window below) and our team will pre-load everything for ${orgName}:`,
            `1. Book 10-Minute Concierge Floor Setup: ${setupUrl}`,
            `2. Open 24/7 Live Sample Floor Preview: ${demoUrl}`,
            '',
            'Best,',
            'Dan',
            'Founder, Smarter.Poker',
            '',
            `One-Click Unsubscribe: ${unsubUrl}`,
            FOOTER_POSTAL_LINE,
          ].join('\n')
        );
        const html = [
          '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:18px 14px;">',
          `<p style="margin:0 0 14px;">Hi ${escapeHtml(orgName)} Team,</p>`,
          '<p style="margin:0 0 14px;">I noticed your Club Commander trial is active, and wanted to offer 10 minutes of hands-on concierge setup so your floor staff does not have to enter tournament blind sheets or cash stakes manually.</p>',
          `<p style="margin:0 0 14px;">Reply directly with your tournament structure PDF or cash stakes, or pick a quick setup slot below and we will configure <strong>${escapeHtml(orgName)}</strong> for you:</p>`,
          `<p style="margin:0 0 10px;"><a href="${escapeHtml(setupUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">Book 10-Minute Concierge Floor Setup (${escapeHtml(orgName)})</a></p>`,
          `<p style="margin:0 0 16px;"><a href="${escapeHtml(demoUrl)}" style="color:#1d4ed8;font-weight:600;text-decoration:underline;">Explore 24/7 Live Sample Floor</a></p>`,
          '<p style="margin:0 0 20px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>',
          '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
          `<a href="${escapeHtml(unsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
          '</p>',
          '</div>',
        ].join('');

        const mailRes = await sendTransactionalEmail({
          to: cleanEmail,
          subject,
          text,
          html,
          headers: {
            'List-Unsubscribe': `<${unsubUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
          idempotencyKey: `commander-trial-day5-stalled-${sub.id}`,
          fetchImpl,
        });
        emailDelivered = Boolean(mailRes?.ok);
      }

      if (emailDelivered || ownerBell?.ok) {
        if (emailDelivered) day5StalledRescuesSent += 1;
        sentDay5Ids.add(subIdKey);
        await Promise.resolve(
          supabase
            .from('growth_captured_leads')
            .upsert(
              {
                table_code: `TR5-${subIdKey}`.slice(0, 32),
                vertical: 'poker_clubs',
                role_type: 'club_manager',
                organization_name: orgName,
                email: cleanEmail || null,
                contact_key: `trial_retention:${subIdKey}`,
                triage_status: 'contacted',
                utm_source: 'trial_retention_autopilot',
                tool_config: {
                  isTrialRetentionReceipt: true,
                  subscriptionId: subIdKey,
                  day5StalledRescueSentAt: nowIso,
                },
                updated_at: nowIso,
              },
              { onConflict: 'table_code' }
            )
            .select('id')
        ).catch(() => null);
        items.push({
          subscriptionId: sub.id,
          stage: 'day5_stalled_rescue',
          organizationName: orgName,
          emailSent: emailDelivered,
          ownerNotified: Boolean(ownerBell?.ok),
        });
      }
      continue;
    }

    // 2) Day-21 Executive Value Receipt (21..26 days after trial start, > 0 activity, not yet sent)
    if (
      elapsedDays >= 21 &&
      elapsedDays <= 26 &&
      totalActivity > 0 &&
      !meta.day21ValueReceiptSentAt &&
      !sentDay21Ids.has(subIdKey)
    ) {
      day21CandidatesCount += 1;
      const rawEstSavings = Number(
        meta.estimatedLegacyFeeSavingsDollars ?? sub.estimated_legacy_fee_savings_dollars ?? 0
      );
      const estimatedLegacyFeeSavingsDollars =
        Number.isFinite(rawEstSavings) && rawEstSavings > 0
          ? Math.round(rawEstSavings)
          : Math.max(180, pokerTables * 65);

      const valueScorecard = {
        playersSeated,
        smsAlertsSent,
        clockHoursRun,
        estimatedLegacyFeeSavingsDollars,
      };

      if (dryRun) {
        items.push({
          subscriptionId: sub.id,
          stage: 'day21_value_receipt',
          organizationName: orgName,
          email: cleanEmail || null,
          valueScorecard,
          dryRun: true,
        });
        continue;
      }

      if (cleanEmail && cleanEmail.includes('@') && !(await isContactSuppressed(supabase, cleanEmail, null))) {
        const unsubUrl = buildGrowthUnsubscribeUrl(`email:${cleanEmail}`, `email:${cleanEmail}`);
        const savingsFormatted = `$${estimatedLegacyFeeSavingsDollars.toLocaleString('en-US')}`;
        const subject = sanitizeDashes(
          `${orgName} 21-Day Club Commander Floor Value Summary (${playersSeated} Players Seated)`
        );
        const text = sanitizeDashes(
          [
            `Hi ${orgName} Leadership,`,
            '',
            `Here is your 21-day Club Commander live floor activity and value scorecard for ${orgName}:`,
            `- Players Seated via Digital Waitlist & Floor Desk: ${playersSeated}`,
            `- Instant Player SMS Seat Alerts Sent: ${smsAlertsSent}`,
            `- Synchronized Smart TV Tournament Clock Hours Run: ${clockHoursRun}`,
            `- Estimated Legacy Per-Table Software Fee Savings: ${savingsFormatted}`,
            '',
            `Your room configuration, blind structures, and player waitlist history carry seamlessly into your ongoing flat-rate room plan with zero action needed. Reply anytime if you want help adding extra Lobby TV displays or tournament templates.`,
            '',
            'Best,',
            'Dan',
            'Founder, Smarter.Poker',
            '',
            `One-Click Unsubscribe: ${unsubUrl}`,
            FOOTER_POSTAL_LINE,
          ].join('\n')
        );
        const html = [
          '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:600px;margin:0 auto;padding:18px 14px;">',
          `<p style="margin:0 0 14px;">Hi ${escapeHtml(orgName)} Leadership,</p>`,
          `<p style="margin:0 0 14px;">Here is your 21-day Club Commander live floor activity and value summary for <strong>${escapeHtml(orgName)}</strong>:</p>`,
          '<div style="background:#f8fafc;border:1px solid #cbd5e1;padding:14px 16px;margin:0 0 16px;">',
          `<div style="margin:0 0 6px;"><strong>Players Seated:</strong> ${playersSeated}</div>`,
          `<div style="margin:0 0 6px;"><strong>Instant SMS Seat Alerts Sent:</strong> ${smsAlertsSent}</div>`,
          `<div style="margin:0 0 6px;"><strong>Smart TV Clock Hours Run:</strong> ${clockHoursRun}</div>`,
          `<div><strong>Estimated Legacy Per-Table Fee Savings:</strong> ${escapeHtml(savingsFormatted)}</div>`,
          '</div>',
          '<p style="margin:0 0 16px;">Your floor setup, tournament blind structures, and waitlist history continue seamlessly with zero downtime. Reply directly anytime if our team can help configure additional Smart TV displays or upcoming series schedules.</p>',
          '<p style="margin:0 0 20px;">Best,<br>Dan<br>Founder, Smarter.Poker</p>',
          '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
          `<a href="${escapeHtml(unsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
          '</p>',
          '</div>',
        ].join('');

        const mailRes = await sendTransactionalEmail({
          to: cleanEmail,
          subject,
          text,
          html,
          headers: {
            'List-Unsubscribe': `<${unsubUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
          idempotencyKey: `commander-trial-day21-receipt-${sub.id}`,
          fetchImpl,
        });
        if (mailRes?.ok) {
          day21ValueReceiptsSent += 1;
          sentDay21Ids.add(subIdKey);
          await Promise.resolve(
            supabase
              .from('growth_captured_leads')
              .upsert(
                {
                  table_code: `TR21-${subIdKey}`.slice(0, 32),
                  vertical: 'poker_clubs',
                  role_type: 'club_manager',
                  organization_name: orgName,
                  email: cleanEmail || null,
                  contact_key: `trial_retention:${subIdKey}`,
                  triage_status: 'contacted',
                  utm_source: 'trial_retention_autopilot',
                  tool_config: {
                    isTrialRetentionReceipt: true,
                    subscriptionId: subIdKey,
                    day21ValueReceiptSentAt: nowIso,
                    day21ValueScorecard: valueScorecard,
                  },
                  updated_at: nowIso,
                },
                { onConflict: 'table_code' }
              )
              .select('id')
          ).catch(() => null);
          items.push({
            subscriptionId: sub.id,
            stage: 'day21_value_receipt',
            organizationName: orgName,
            emailSent: true,
            valueScorecard,
          });
        }
      }
    }
  }

  return {
    ok: true,
    dryRun: Boolean(dryRun),
    scannedCount: subRows.length,
    day5CandidatesCount,
    day21CandidatesCount,
    day5StalledRescuesSent,
    day21ValueReceiptsSent,
    ownerAlertsSent,
    items,
  };
}

/**
 * Zero-Residue Pre-Market Self-Test (`runGrowthPreMarketSelfTest`):
 * Exercises Phase 19 Digest Bucket Separation, Single-Word Disambiguation,
 * Offline-to-Online SMS Keyword parsing, and $1-Trial Retention Autopilot
 * dry-run in memory (`0` synthetic DB writes or production residue).
 */
export async function runGrowthPreMarketSelfTest(
  _supabase = null,
  { referenceDate = new Date() } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const refMs = Number.isFinite(refDate.getTime()) ? refDate.getTime() : Date.now();

  // 1. Digest Bucket Separation check
  const humanLead = { id: 'st-human', utm_source: 'instagram', tool_config: {} };
  const scrapedUtmLead = { id: 'st-scraped-1', utm_source: 'autonomous_scraper', tool_config: {} };
  const scrapedTcLead = {
    id: 'st-scraped-2',
    utm_source: null,
    tool_config: { source: 'autonomous_scraper' },
  };
  const digestBucketSeparationOk =
    isAutonomousScraperCapturedRow(humanLead) === false &&
    isAutonomousScraperCapturedRow(scrapedUtmLead) === true &&
    isAutonomousScraperCapturedRow(scrapedTcLead) === true;

  // 2. Single-Word Disambiguation check
  const rejectsUnrelatedGeneric =
    verifyEntityMatchesDiscoveredDomain(
      'Oasis Poker Club',
      'https://oasiscarwash.com',
      'Oasis Express Car Wash'
    ) === false;
  const acceptsPokerCorroboratedGeneric =
    verifyEntityMatchesDiscoveredDomain(
      'Oasis Poker Club',
      'https://oasisclub.net',
      'The Oasis Club',
      { pageText: "Nightly No-Limit Hold'em Poker Tournaments & Cash Waitlist" }
    ) === true;
  const acceptsCityCorroboratedGeneric =
    verifyEntityMatchesDiscoveredDomain(
      'Diamond Card Room',
      'https://diamondroom.com',
      'Diamond Room Austin',
      { city: 'Austin' }
    ) === true;
  const singleWordDisambiguationOk =
    rejectsUnrelatedGeneric &&
    acceptsPokerCorroboratedGeneric &&
    acceptsCityCorroboratedGeneric;

  // 3. SMS Keyword Parsing check
  const clockKw = parseOfflineToOnlineSmsKeyword('clock mike21');
  const charityKw = parseOfflineToOnlineSmsKeyword('CHARITY');
  const barKw = parseOfflineToOnlineSmsKeyword('bar pub09');
  const demoKw = parseOfflineToOnlineSmsKeyword('DEMO');
  const stopIgnored = parseOfflineToOnlineSmsKeyword('STOP');
  const joinCodeIgnored = parseOfflineToOnlineSmsKeyword('JOIN HG-234567');
  const smsKeywordParsingOk =
    clockKw?.keyword === 'CLOCK' &&
    clockKw?.partnerCode === 'MIKE21' &&
    clockKw?.vertical === 'home_games' &&
    charityKw?.vertical === 'charities' &&
    barKw?.vertical === 'bar_leagues' &&
    demoKw?.vertical === 'poker_clubs' &&
    demoKw?.provisionsClock === false &&
    stopIgnored === null &&
    joinCodeIgnored === null;

  // 4. Trial Retention Autopilot Dry-Run (ephemeral in-memory DB, 0 synthetic residue)
  let writesAttempted = 0;
  const day6Iso = new Date(refMs - 6 * 86_400_000).toISOString();
  const day22Iso = new Date(refMs - 22 * 86_400_000).toISOString();
  const ephemeralRows = [
    {
      id: 'ephemeral-sub-day5',
      status: 'trialing',
      organization_name: 'SelfTest Stalled Room',
      owner_email: 'gm@stalledroom.example',
      trial_started_at: day6Iso,
      players_seated: 0,
      sms_alerts_sent: 0,
      clock_hours_run: 0,
      metadata: {},
    },
    {
      id: 'ephemeral-sub-day21',
      status: 'trialing',
      organization_name: 'SelfTest Active Room',
      owner_email: 'gm@activeroom.example',
      trial_started_at: day22Iso,
      players_seated: 84,
      sms_alerts_sent: 140,
      clock_hours_run: 36,
      poker_tables: 10,
      metadata: {},
    },
  ];
  const ephemeralSb = {
    from(table) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
        limit: async () => ({
          data: table === 'commander_subscriptions' ? ephemeralRows : [],
          error: null,
        }),
        update: () => {
          writesAttempted += 1;
          return chain;
        },
        insert: () => {
          writesAttempted += 1;
          return chain;
        },
        upsert: () => {
          writesAttempted += 1;
          return chain;
        },
      };
      return chain;
    },
  };

  const dryRetention = await runCommanderTrialRetentionAutopilot(ephemeralSb, {
    dryRun: true,
    referenceDate: refDate,
  });
  const trialRetentionDryRunOk =
    dryRetention.ok === true &&
    dryRetention.dryRun === true &&
    dryRetention.day5CandidatesCount === 1 &&
    dryRetention.day21CandidatesCount === 1 &&
    dryRetention.day5StalledRescuesSent === 0 &&
    dryRetention.day21ValueReceiptsSent === 0 &&
    writesAttempted === 0;

  const checks = {
    digestBucketSeparation: digestBucketSeparationOk,
    singleWordDisambiguation: singleWordDisambiguationOk,
    smsKeywordParsing: smsKeywordParsingOk,
    trialRetentionDryRun: trialRetentionDryRunOk,
  };
  const values = Object.values(checks);
  const passedChecksCount = values.filter(Boolean).length;
  const failedChecksCount = values.length - passedChecksCount;

  return {
    ok: failedChecksCount === 0,
    passedChecksCount,
    failedChecksCount,
    syntheticResidueCount: writesAttempted,
    checks,
  };
}

// ============================================================================
// PHASE 24: Stranded Owner-Approval Draft Recovery, Bulk Draft Preview &
// Fingerprint-Locked Approval Stamping, and #1 Hot Priority JAQK Digest Pinning
// ============================================================================

const CLOSED_OR_PARKED_HYGIENE_STATUSES = new Set([
  'permanently_closed',
  'suspect_parked',
  'dead_domain',
  'dead_or_parked',
  'healed_off_topic',
]);

/**
 * Loads attributed `ao_...` outreach prospects who launched or explored the live
 * Club JAQK floor (`demo_launched_at` or `demo_surfaces_explored.length > 0`)
 * for pinning to the #1 Hot Priority section of the 8am/12pm/5pm CT digest.
 */
export async function loadAttributedJaqkDigestPriorityProspects(
  supabase,
  { sinceIso = null, limit = 12 } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') return [];
  try {
    let q = supabase
      .from('growth_auto_outreach_queue')
      .select(
        'id, tracking_token, prospect_email, organization_name, prospect_name, city, state, vertical, outreach_status, demo_launched_at, demo_surfaces_explored, last_error, metadata'
      );
    if (typeof q?.limit === 'function') q = q.limit(200);
    const res = await Promise.resolve(q).catch(() => ({ data: [], error: null }));
    const rows = !res?.error && Array.isArray(res?.data) ? res.data : [];
    const matched = rows.filter((r) => {
      if (!r || typeof r !== 'object') return false;
      const tok = String(r.tracking_token || '').trim();
      if (!tok.startsWith('ao_')) return false;
      const st = String(r.outreach_status || '').trim().toLowerCase();
      if (['unsubscribed', 'bounced', 'skipped'].includes(st)) return false;
      const surfaces = Array.isArray(r.demo_surfaces_explored)
        ? r.demo_surfaces_explored.filter((s) => typeof s === 'string' && s.trim())
        : [];
      const hasJaqkVisit = Boolean(r.demo_launched_at) || surfaces.length > 0;
      if (!hasJaqkVisit) return false;
      if (sinceIso && r.demo_launched_at && String(r.demo_launched_at) < String(sinceIso) && surfaces.length === 0) {
        return false;
      }
      return true;
    });
    matched.sort((a, b) => {
      const aSurf = Array.isArray(a.demo_surfaces_explored) ? a.demo_surfaces_explored.length : 0;
      const bSurf = Array.isArray(b.demo_surfaces_explored) ? b.demo_surfaces_explored.length : 0;
      if (bSurf !== aSurf) return bSurf - aSurf;
      return String(b.demo_launched_at || '').localeCompare(String(a.demo_launched_at || ''));
    });
    return matched.slice(0, Math.max(1, Math.min(25, Number(limit) || 12)));
  } catch {
    return [];
  }
}

function renderHotJaqkDigestPriorityHtml(rows, awaitingReviewUrl) {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  const cards = rows
    .map((r) => {
      const org = sanitizeDashes(r.organization_name || r.prospect_name || r.prospect_email || 'Poker Room');
      const loc = [r.city, r.state].filter(Boolean).join(', ');
      const surfaces = Array.isArray(r.demo_surfaces_explored)
        ? r.demo_surfaces_explored.filter(Boolean)
        : [];
      const surfaceDesc =
        surfaces.length > 0
          ? `${surfaces.length} JAQK Screen(s): ${describeExploredCommanderSurfaces(surfaces).join(', ') || surfaces.join(', ')}`
          : 'Launched Live Club JAQK Floor';
      return [
        '<div style="background:#0b1220;border:1.5px solid #00d4ff;padding:12px 14px;margin-bottom:8px;">',
        `<div style="font-size:14px;font-weight:900;color:#f8fafc;">[#1 HOT JAQK VISITOR] ${escapeHtml(org)}${loc ? ` (${escapeHtml(loc)})` : ''}</div>`,
        `<div style="font-size:12px;color:#cbd5e1;margin:4px 0 6px;">${escapeHtml(r.prospect_email || '')} | ${escapeHtml(surfaceDesc)}</div>`,
        `<a href="${escapeHtml(awaitingReviewUrl)}" style="color:#00d4ff;font-size:12px;font-weight:800;">Open In Approval Queue -&gt;</a>`,
        '</div>',
      ].join('');
    })
    .join('');
  return [
    '<div style="background:#131e32;border:1.5px solid #00d4ff;padding:14px;margin:0 0 16px;">',
    `<div style="font-size:12px;font-weight:900;letter-spacing:1.2px;color:#00d4ff;text-transform:uppercase;margin-bottom:8px;">#1 Hot Priority: Attributed Club JAQK Demo Visitors (${rows.length})</div>`,
    cards,
    `<div style="margin-top:6px;"><a href="${escapeHtml(awaitingReviewUrl)}" style="color:#38bdf8;font-size:12px;font-weight:800;">Approve Pending Follow-Ups &amp; Tier A+ Drafts (${escapeHtml(awaitingReviewUrl)})</a></div>`,
    '</div>',
  ].join('');
}

function renderHotJaqkDigestPriorityText(rows, awaitingReviewUrl) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  return [
    '',
    `#1 HOT PRIORITY - ATTRIBUTED CLUB JAQK DEMO VISITORS (${rows.length}):`,
    ...rows.map((r) => {
      const org = sanitizeDashes(r.organization_name || r.prospect_name || r.prospect_email || 'Poker Room');
      const loc = [r.city, r.state].filter(Boolean).join(', ');
      const surfaces = Array.isArray(r.demo_surfaces_explored) ? r.demo_surfaces_explored.filter(Boolean) : [];
      return `- [JAQK HOT] ${org}${loc ? ` (${loc})` : ''} | ${r.prospect_email || ''} | Screens: ${surfaces.length || 1} | Review: ${awaitingReviewUrl}`;
    }),
  ];
}

function evaluateStrandedOutreachDraftDisqualification(row, venueStateMap = null) {
  if (!row || typeof row !== 'object') return 'disqualified_missing_row';
  const meta =
    row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? row.metadata
      : {};

  // 1. Closed / parked / suppressed room hygiene
  const hygieneStatus = String(
    meta.directoryHygieneStatus ||
      meta.directoryHygiene?.status ||
      meta.websiteHealthStatus ||
      ''
  )
    .trim()
    .toLowerCase();
  if (
    meta.excludeFromOutreach === true ||
    meta.directoryHygiene?.excludeFromOutreach === true ||
    CLOSED_OR_PARKED_HYGIENE_STATUSES.has(hygieneStatus)
  ) {
    return 'disqualified_closed_or_parked_room';
  }
  const vid = Number(row.venue_id);
  if (Number.isFinite(vid) && vid > 0 && venueStateMap instanceof Map && venueStateMap.has(vid)) {
    const vInfo = venueStateMap.get(vid);
    if (
      vInfo.is_active === false ||
      vInfo.is_suppressed === true ||
      CLOSED_OR_PARKED_HYGIENE_STATUSES.has(String(vInfo.website_health_status || '').toLowerCase())
    ) {
      return 'disqualified_closed_or_parked_room';
    }
  }

  // 2. Email format & synthetic/internal check
  const cleanEmail = String(row.prospect_email || '').trim().toLowerCase();
  const atIdx = cleanEmail.indexOf('@');
  if (!cleanEmail || atIdx <= 0 || atIdx === cleanEmail.length - 1) {
    return 'disqualified_invalid_email';
  }
  if (
    isSyntheticOrInternalLeadContact({
      email: cleanEmail,
      displayName: row.prospect_name,
      organizationName: row.organization_name,
      ownerUserId: OWNER_USER_ID,
    })
  ) {
    return 'disqualified_synthetic_or_internal';
  }

  // 3. Non-decision-maker department prefixes (privacy@, hr@, careers@, abuse@, noreply@, reservations@, press@, etc.)
  const localPart = cleanEmail.slice(0, atIdx);
  const emailDomain = cleanEmail.slice(atIdx + 1);
  if (isBlockedDepartmentEmailLocalPart(localPart)) {
    return 'disqualified_department_mailbox';
  }
  const sourceMethod = String(meta.extractionMethod || 'mailto').trim() || 'mailto';
  if (!isEligibleScrapedOutreachEmail(cleanEmail, { sourceMethod })) {
    return 'disqualified_department_mailbox';
  }

  // 4. PR agencies, sports portals, aggregators, and non-prospect domains
  if (
    autonomousLeadScraperMod.EXTERNAL_PR_AND_AD_AGENCY_DOMAINS?.has?.(emailDomain) ||
    isBlockedSportsMediaOrAffiliateDomain(cleanEmail) ||
    (row.website_url && isBlockedSportsMediaOrAffiliateDomain(row.website_url)) ||
    (row.recipient_domain && isBlockedSportsMediaOrAffiliateDomain(row.recipient_domain)) ||
    (row.website_url && isNewsOrAggregatorUrl(row.website_url)) ||
    isDisqualifiedProspectBeforeSend({ ...row, prospect_email: cleanEmail })
  ) {
    return 'disqualified_non_prospect_domain';
  }

  // 5. Proved website + strict attribution + single-generic-word entity/domain disambiguation
  if (!websiteWasProved(row)) {
    return 'disqualified_unproved_website';
  }
  const siteUrl = String(row.website_url || row.source_url || '').trim();
  const orgName = String(row.organization_name || row.prospect_name || '').trim();
  const combinedOrg = [orgName, meta.hostVenueName].filter(Boolean).join(' ').trim();
  if (
    !siteUrl ||
    !isAttributableOutreachEmail(cleanEmail, {
      websiteUrl: siteUrl,
      organizationName: combinedOrg,
      sourceMethod,
    })
  ) {
    return 'disqualified_entity_domain_mismatch';
  }

  if (orgName && siteUrl) {
    const snippetText = String(meta.domEvidenceSnippet || meta.domEvidence?.snippet || meta.evidenceSnippet || '');
    const titleHint = String(meta.pageTitle || '');
    if (
      !verifyEntityMatchesDiscoveredDomain(orgName, siteUrl, {
        title: titleHint,
        pageText: snippetText,
        city: row.city || '',
      })
    ) {
      return 'disqualified_single_word_domain_mismatch';
    }
  }

  return null;
}

/**
 * Recovers valid `growth_auto_outreach_queue` drafts that were previously stranded
 * in `outreach_status = 'skipped'` with `last_error = 'owner_approval_required'` (Phase 24 Item 7).
 *  - Re-validates every row against strict entity/domain disambiguation, department-mailbox
 *    filtering, PR-agency / sports-portal blocklists, and closed/parked room hygiene.
 *  - Permanently disqualifies bad rows (`last_error = 'disqualified_*'`).
 *  - Restores valid prospect drafts to `outreach_status = 'queued'` (with
 *    `last_error = 'owner_approval_required'`) so they surface in the Approval Draft Queue.
 */
export async function recoverStrandedOwnerApprovalDrafts(
  supabase,
  { limit = 200, nowIso = new Date().toISOString(), dryRun = false } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return {
      ok: false,
      dryRun: Boolean(dryRun),
      scannedCount: 0,
      recoveredCount: 0,
      disqualifiedCount: 0,
      unsubscribedCount: 0,
      recoveredIds: [],
      disqualified: [],
    };
  }

  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 200));
  let res = null;
  try {
    res = await supabase
      .from('growth_auto_outreach_queue')
      .select(
        'id, dedupe_key, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, source_url, website_url, venue_id, city, state, outreach_status, touch_count, touch1_sent_at, touch2_sent_at, last_error, recipient_domain, metadata'
      )
      .eq('outreach_status', 'skipped')
      .eq('last_error', 'owner_approval_required')
      .limit(safeLimit);
  } catch {
    res = null;
  }

  const rows = !res?.error && Array.isArray(res?.data) ? res.data : [];
  if (rows.length === 0) {
    return {
      ok: true,
      dryRun: Boolean(dryRun),
      scannedCount: 0,
      recoveredCount: 0,
      disqualifiedCount: 0,
      unsubscribedCount: 0,
      recoveredIds: [],
      disqualified: [],
    };
  }

  // Batch-read linked `poker_venues` health/suppression flags when present
  const venueIds = [
    ...new Set(
      rows
        .map((r) => Number(r?.venue_id))
        .filter((n) => Number.isFinite(n) && n > 0)
    ),
  ].slice(0, 100);
  const venueStateMap = new Map();
  if (venueIds.length > 0) {
    try {
      // in-list: bounded max 100 venue IDs for stranded draft hygiene verification
      const vRes = await supabase
        .from('poker_venues')
        .select('id, is_active, is_suppressed, website_health_status')
        .in('id', venueIds.slice(0, 100));
      if (!vRes?.error && Array.isArray(vRes?.data)) {
        for (const v of vRes.data) {
          if (v?.id != null) venueStateMap.set(Number(v.id), v);
        }
      }
    } catch {
      /* graceful fallback on lightweight mocks */
    }
  }

  let recoveredCount = 0;
  let disqualifiedCount = 0;
  let unsubscribedCount = 0;
  const recoveredIds = [];
  const disqualified = [];

  for (const row of rows) {
    if (!row?.id) continue;
    const cleanEmail = String(row.prospect_email || '').trim().toLowerCase();
    const disqReason = evaluateStrandedOutreachDraftDisqualification(row, venueStateMap);
    if (disqReason) {
      disqualifiedCount += 1;
      disqualified.push({ id: row.id, email: cleanEmail || null, reason: disqReason });
      if (!dryRun) {
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              outreach_status: 'skipped',
              last_error: disqReason,
              next_touch_after: null,
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
      }
      continue;
    }

    const optOut = await readColdOutreachOptOut(supabase, cleanEmail, row.prospect_phone || null);
    const suppressed = optOut === true || (await isContactSuppressed(supabase, cleanEmail, row.prospect_phone || null));
    if (suppressed) {
      unsubscribedCount += 1;
      disqualified.push({ id: row.id, email: cleanEmail, reason: 'disqualified_suppressed' });
      if (!dryRun) {
        await Promise.resolve(
          supabase
            .from('growth_auto_outreach_queue')
            .update({
              outreach_status: 'unsubscribed',
              last_error: 'disqualified_suppressed',
              next_touch_after: null,
              updated_at: nowIso,
            })
            .eq('id', row.id)
            .select('id')
        ).catch(() => null);
      }
      continue;
    }

    const restoredStatus = row.touch2_sent_at
      ? 'touch2_sent'
      : row.touch1_sent_at
        ? 'touch1_sent'
        : 'queued';

    recoveredCount += 1;
    recoveredIds.push(row.id);
    if (!dryRun) {
      await Promise.resolve(
        supabase
          .from('growth_auto_outreach_queue')
          .update({
            outreach_status: restoredStatus,
            last_error: 'owner_approval_required',
            updated_at: nowIso,
          })
          .eq('id', row.id)
          .select('id')
      ).catch(() => null);
    }
  }

  return {
    ok: true,
    dryRun: Boolean(dryRun),
    scannedCount: rows.length,
    recoveredCount,
    disqualifiedCount,
    unsubscribedCount,
    recoveredIds,
    disqualified,
  };
}

function resolvePendingTouchStepForDraftRow(row, explicitTouchStep = null) {
  if (explicitTouchStep !== null && explicitTouchStep !== undefined && explicitTouchStep !== '') {
    if (explicitTouchStep === 1 || explicitTouchStep === '1') return 1;
    if (explicitTouchStep === 2 || explicitTouchStep === '2') return 2;
    if (explicitTouchStep === 3 || explicitTouchStep === '3') return 3;
    const cleanStep = String(explicitTouchStep).trim();
    if (
      [
        'behavioral_demo_followup',
        'post_demo_followup',
        'clicked_followup',
        'resurrection_60d',
      ].includes(cleanStep)
    ) {
      return cleanStep;
    }
  }
  const st = String(row?.outreach_status || 'queued').trim().toLowerCase();
  const surfaces = Array.isArray(row?.demo_surfaces_explored)
    ? row.demo_surfaces_explored.filter((s) => typeof s === 'string' && s.trim())
    : [];
  if (
    !row?.demo_followup_sent_at &&
    surfaces.length >= 3 &&
    row?.touch1_sent_at
  ) {
    return 'behavioral_demo_followup';
  }
  if (!row?.demo_followup_sent_at && row?.demo_launched_at && row?.touch1_sent_at) {
    return 'post_demo_followup';
  }
  if (st === 'touch2_sent' || Number(row?.touch_count) === 2) return 3;
  if (st === 'touch1_sent' || Number(row?.touch_count) === 1) return 2;
  return 1;
}

async function renderDeterministicOutreachDraftsForRows(
  supabase,
  rows,
  { touchStep = null, referenceDate = new Date() } = {}
) {
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const venueIds = [
    ...new Set(
      rows
        .map((r) => Number(r?.venue_id))
        .filter((n) => Number.isInteger(n) && n > 0)
    ),
  ].slice(0, 50);
  const demandLocRows = rows.filter(
    (r) =>
      (r?.city || r?.state) &&
      ['poker_clubs', 'bar_leagues', 'casino_vendors'].includes(
        String(r?.vertical || 'poker_clubs').trim().toLowerCase()
      )
  );
  const [venuePersonalizationMap, metroDemandMap] = await Promise.all([
    venueIds.length > 0
      ? loadVenueTournamentAndStakesPersonalization(supabase, venueIds).catch(() => new Map())
      : Promise.resolve(new Map()),
    demandLocRows.length > 0
      ? loadMetroPlayerDemandCounts(supabase, demandLocRows).catch(() => null)
      : Promise.resolve(null),
  ]);

  const renderedItems = [];
  for (const row of rows) {
    if (!row?.id) continue;
    const cleanEmail = String(row.prospect_email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) continue;
    const resolvedStep = resolvePendingTouchStepForDraftRow(row, touchStep);
    const meta =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? row.metadata
        : {};

    if (resolvedStep === 'behavioral_demo_followup') {
      const behav = buildBehavioralDemoFollowupEmail(
        { ...row, prospect_email: cleanEmail },
        { exploredSurfaces: row.demo_surfaces_explored || [] }
      );
      const fp = emailFingerprint(behav);
      renderedItems.push({
        id: row.id,
        to: cleanEmail,
        organizationName: row.organization_name || row.prospect_name || 'Poker Room',
        city: row.city || null,
        state: row.state || null,
        vertical: row.vertical || 'poker_clubs',
        touchStep: resolvedStep,
        letterKind: null,
        approvable: false,
        subject: behav.subject,
        text: behav.text,
        fingerprint: fp,
        confidenceTier:
          meta.domainConfidenceTier || meta.domEvidence?.confidenceTier || 'B',
        domEvidenceSnippet:
          meta.domEvidenceSnippet || meta.domEvidence?.snippet || null,
        demoLaunched: Boolean(row.demo_launched_at) || (row.demo_surfaces_explored || []).length > 0,
        renderContext: null,
      });
      continue;
    }

    const kind = !row.touch1_sent_at && resolvedStep === 1 ? letterKind(row) : null;
    const exactLetter = kind && LETTERS[kind] ? writeLetter(row, LETTERS[kind]) : null;
    if (exactLetter) {
      const letterFp = emailFingerprint(exactLetter);
      renderedItems.push({
        id: row.id,
        to: cleanEmail,
        organizationName: row.organization_name || row.prospect_name || 'Poker Room',
        city: row.city || null,
        state: row.state || null,
        vertical: row.vertical || 'poker_clubs',
        touchStep: resolvedStep,
        letterKind: kind,
        approvable: true,
        subject: exactLetter.subject,
        text: exactLetter.text,
        fingerprint: letterFp,
        confidenceTier:
          meta.domainConfidenceTier || meta.domEvidence?.confidenceTier || 'B',
        domEvidenceSnippet:
          meta.domEvidenceSnippet || meta.domEvidence?.snippet || null,
        demoLaunched: Boolean(row.demo_launched_at) || (row.demo_surfaces_explored || []).length > 0,
        renderContext: null,
      });
      continue;
    }

    const venuePers =
      row.venue_id && typeof venuePersonalizationMap?.get === 'function'
        ? venuePersonalizationMap.get(row.venue_id) || null
        : null;
    const rawLocalDemand =
      (resolvedStep === 1 || resolvedStep === 3) &&
      metroDemandMap &&
      typeof metroDemandMap.resolveCount === 'function'
        ? metroDemandMap.resolveCount(row.city, row.state)
        : 0;
    const chosenVariant =
      resolvedStep === 1 ? row.subject_variant || meta.subjectVariant || 'a' : null;
    const renderContext = {
      featuredTournamentLabel: venuePers?.featuredTournamentLabel || null,
      cashStakesLabel: venuePers?.cashStakesLabel || null,
      pokerTables: venuePers?.pokerTables ?? meta.pokerTables ?? null,
      localPlayerDemandCount: rawLocalDemand >= 3 ? rawLocalDemand : 0,
      demoSurfacesExplored: Array.isArray(row.demo_surfaces_explored)
        ? row.demo_surfaces_explored
        : [],
      subjectVariant: chosenVariant,
    };

    const unsubUrl = buildGrowthUnsubscribeUrl(`email:${cleanEmail}`, `email:${cleanEmail}`);
    const content = buildAutonomousProspectOutreachEmail(
      { ...row, prospect_email: cleanEmail },
      {
        touchNumber: resolvedStep,
        unsubUrl,
        ...renderContext,
        referenceDate: refDate,
      }
    );
    const fp = emailFingerprint(content);
    renderedItems.push({
      id: row.id,
      to: cleanEmail,
      organizationName: row.organization_name || row.prospect_name || 'Poker Room',
      city: row.city || null,
      state: row.state || null,
      vertical: row.vertical || 'poker_clubs',
      touchStep: resolvedStep,
      letterKind: kind,
      approvable: false,
      subject: content.subject,
      text: content.text,
      fingerprint: fp,
      subjectVariant: chosenVariant,
      confidenceTier:
        meta.domainConfidenceTier || meta.domEvidence?.confidenceTier || 'B',
      domEvidenceSnippet:
        meta.domEvidenceSnippet || meta.domEvidence?.snippet || null,
      demoLaunched: Boolean(row.demo_launched_at) || (row.demo_surfaces_explored || []).length > 0,
      renderContext,
    });
  }

  return renderedItems;
}

async function loadSelectedOutreachBatchRows(supabase, ids = []) {
  const cleanIds = [
    ...new Set(
      (Array.isArray(ids) ? ids : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    ),
  ].slice(0, 100);
  if (!supabase || typeof supabase.from !== 'function' || cleanIds.length === 0) {
    return [];
  }
  const colsPrimary =
    'id, tracking_token, prospect_email, prospect_phone, prospect_name, organization_name, vertical, source_type, source_url, website_url, venue_id, series_id, city, state, prebuilt_asset_url, demo_url, outreach_status, touch_count, touch1_sent_at, touch2_sent_at, touch3_sent_at, demo_launched_at, demo_surfaces_explored, demo_followup_sent_at, subject_variant, recipient_domain, last_error, metadata';
  const colsFallback =
    'id, tracking_token, prospect_email, prospect_name, organization_name, vertical, source_type, website_url, venue_id, city, state, prebuilt_asset_url, demo_url, outreach_status, touch_count, touch1_sent_at, touch2_sent_at, last_error, metadata';
  try {
    // in-list: bounded max 100 outreach queue IDs selected for batch preview/decision
    let res = await supabase.from('growth_auto_outreach_queue').select(colsPrimary).in('id', cleanIds);
    if (res?.error) {
      // in-list: bounded max 100 outreach queue IDs fallback select
      res = await supabase.from('growth_auto_outreach_queue').select(colsFallback).in('id', cleanIds);
    }
    return !res?.error && Array.isArray(res?.data) ? res.data : [];
  } catch {
    return [];
  }
}

export async function previewOutreachDraftBatch(
  supabase,
  { ids = [], touchStep = null, referenceDate = new Date() } = {}
) {
  const rows = await loadSelectedOutreachBatchRows(supabase, ids);
  if (rows.length === 0) {
    return { ok: false, error: 'Select At Least One Outreach Draft To Preview.', drafts: [] };
  }
  const drafts = await renderDeterministicOutreachDraftsForRows(supabase, rows, {
    touchStep,
    referenceDate,
  });
  return {
    ok: true,
    count: drafts.length,
    drafts,
  };
}
