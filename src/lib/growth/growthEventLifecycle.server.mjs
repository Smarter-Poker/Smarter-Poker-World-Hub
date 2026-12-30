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
import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { POSTAL_ADDRESS as CANONICAL_POSTAL_ADDRESS } from '../email/postalAddress.mjs';
import { inSendHours } from '../promoCampaigns/sendRules.mjs';
import { guardSmsSend } from '../smsSendGuard.mjs';
import { isPushConfigured, sendWebPush } from '../push/web-push.js';
import {
  AGILE_PLANNING_POKER_NOISE_RE,
  VERTICAL_CONFIG,
  buildGovernanceSafeSocialDraft,
  buildPoweredByOrganizerUrl,
  detectEventMonthAndAnniversary,
  detectSocialLeadUrgency,
  draftLeadMessages,
  generateRefCode,
  harvestPublicCreatorYoutubeLeads,
  harvestPublicNewsOrganizerLeads,
  inferOrganizerHarvestVertical,
  isAgilePlanningPokerNoise,
  isNonPokerHarvestNoise,
  isSyntheticOrInternalLeadContact,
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
} from './pokerLeadEngine.mjs';
import * as leadTokens from './pokerLeadTokens.server.mjs';
import {
  issueGrowthUnsubscribeToken,
  issueOwnerLeadTriageToken,
  issueRollCallRsvpToken,
} from './pokerLeadTokens.server.mjs';

export { harvestPublicCreatorYoutubeLeads, harvestPublicNewsOrganizerLeads };

const SITE_ORIGIN = 'https://smarter.poker';
const FOOTER_POSTAL_LINE = `Smarter.Poker, ${CANONICAL_POSTAL_ADDRESS}`;
const CHICAGO_TIMEZONE = 'America/Chicago';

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

const DEFAULT_HOST_ROLLOVER_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function resolveSharedGrowthTokenSecret() {
  const candidates = [
    process.env.GROWTH_CAPTURE_SECRET,
    process.env.ADMIN_ROUTE_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length >= 16) return c.trim();
  }
  return 'smarter-poker-growth-fallback-dev-only-secret';
}

export function issueHostRolloverToken({
  leadId = '',
  tableCode,
  ttlMs = DEFAULT_HOST_ROLLOVER_TTL_MS,
} = {}) {
  if (typeof leadTokens.issueHostRolloverToken === 'function') {
    return leadTokens.issueHostRolloverToken({
      leadId,
      tableCode,
      ttlMs,
      purpose: 'host_rollover',
    });
  }
  const cleanCode = String(tableCode || '').trim().toUpperCase();
  const cleanId = String(leadId || cleanCode).trim().slice(0, 120);
  if (!cleanId || !/^[A-Z0-9-]{4,24}$/.test(cleanCode)) return null;
  const safeTtl =
    Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0
      ? Math.min(90 * 24 * 60 * 60 * 1000, Math.round(Number(ttlMs)))
      : DEFAULT_HOST_ROLLOVER_TTL_MS;
  const payloadObj = {
    purpose: 'host_rollover',
    id: cleanId,
    c: cleanCode,
    exp: Date.now() + safeTtl,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const mac = createHmac('sha256', resolveSharedGrowthTokenSecret())
    .update(`host_rollover|${payload}`)
    .digest('hex')
    .slice(0, 40);
  return `${payload}.${mac}`;
}

export function verifyHostRolloverToken(token) {
  if (typeof leadTokens.verifyHostRolloverToken === 'function') {
    const delegated = leadTokens.verifyHostRolloverToken(token);
    if (delegated) return delegated;
  }
  const clean = String(token || '').trim();
  const dotIdx = clean.indexOf('.');
  if (dotIdx <= 0) return null;
  const payload = clean.slice(0, dotIdx);
  const sig = clean.slice(dotIdx + 1);
  if (!/^[A-Za-z0-9_-]{8,600}$/.test(payload) || !/^[a-f0-9]{40}$/.test(sig)) return null;
  const expected = createHmac('sha256', resolveSharedGrowthTokenSecret())
    .update(`host_rollover|${payload}`)
    .digest('hex')
    .slice(0, 40);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.purpose && parsed.purpose !== 'host_rollover') return null;
    const cleanCode = String(parsed.c || parsed.tableCode || '').trim().toUpperCase();
    const cleanId = String(parsed.id || parsed.leadId || '').trim();
    if (!cleanId || cleanId.length > 120 || !/^[A-Z0-9-]{4,24}$/.test(cleanCode)) return null;
    if (!Number.isFinite(Number(parsed.exp)) || Number(parsed.exp) <= Date.now()) return null;
    return {
      purpose: 'host_rollover',
      leadId: cleanId,
      tableCode: cleanCode,
      expiresAt: Number(parsed.exp),
    };
  } catch {
    return null;
  }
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
  return isSyntheticOrInternalLeadContact({
    displayName: row.author_handle,
  });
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

export function buildGrowthUnsubscribeUrl(contactKey) {
  const token = issueGrowthUnsubscribeToken(contactKey);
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

async function hasExistingWhaleAlertNotification(supabase, leadId, reason) {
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
  } = {}
) {
  try {
    if (!supabase || typeof supabase.from !== 'function' || !leadRow?.id) {
      return { ok: false, alerted: false, reason: 'missing_lead_or_client' };
    }

    const lockJsonKey =
      reason === 'hot_return'
        ? 'reengageAlertedAt'
        : reason === 'commander_demo'
          ? 'demoRequestedAt'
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
    if (await hasExistingWhaleAlertNotification(supabase, leadRow.id, reason)) {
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
        : reason === 'vendor_rfp'
          ? 'Charity Vendor & Dealer RFP Request'
          : reason === 'hot_return'
            ? '24h+ Returning Whale Host'
            : 'High-Value Whale Lead';

    const bellTitle = `${reasonBadge}: ${orgOrName} (Score ${whaleScore})`.slice(0, 120);
    const bellBody = [
      `Vertical: ${cfg.label}`,
      locationText ? `Location: ${locationText}` : null,
      hydrated.b2b_domain_tier && hydrated.b2b_domain_tier !== 'freemail'
        ? `Domain: ${hydrated.email_domain || hydrated.b2b_domain_tier}`
        : null,
      hydrated.expected_players ? `Players: ${hydrated.expected_players}` : null,
      hydrated.demo_preferred_window ? `Window: ${hydrated.demo_preferred_window}` : null,
    ]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 480);

    const leadDeepPath = `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(hydrated.id))}`;
    const crmUrl = buildPublicUrl(leadDeepPath);

    const notifyRes = await deliverOwnerNotification(
      supabase,
      {
        userId: OWNER_USER_ID,
        type: 'system',
        title: bellTitle,
        body: bellBody || `Table ${hydrated.table_code || ''} ready in Growth Leads CRM.`,
        url: leadDeepPath,
        tag: `growth-whale-${reason}-${hydrated.id}`,
        data: {
          kind: 'growth_owner_whale_alert',
          source: 'growth-whale-alert',
          leadId: String(hydrated.id),
          tableCode: hydrated.table_code || null,
          vertical,
          whaleScore,
          reason: String(reason),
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
          ? `<a href="sms:${escapeHtml(leadPhone)}" style="display:inline-block;padding:10px 16px;margin:0 8px 8px 0;background:#10b981;color:#04131d;font-weight:800;font-size:13px;text-decoration:none;">1-Tap SMS Lead</a>`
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
        '</div>',
        `<div style="margin:0 0 18px;">${quickContactHtml}</div>`,
        '<div style="background:#081121;border:1px solid #1e293b;padding:12px 14px;margin:0 0 18px;">',
        '<div style="font-size:12px;font-weight:700;color:#38bdf8;margin-bottom:8px;">1-Tap Mobile Triage Actions</div>',
        `<a href="${escapeHtml(triageUrls.contactedUrl)}" style="color:#34d399;margin-right:12px;font-size:13px;font-weight:700;">Mark Contacted</a>`,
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
        idempotencyKey: `owner-whale-alert-${reason}-${hydrated.id}`,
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
        callerKey: `owner-whale:${reason}:${hydrated.id}`,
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

const REDDIT_HARVEST_FEEDS = Object.freeze([
  { subreddit: 'poker', query: 'tournament clock', defaultVertical: 'home_games' },
  { subreddit: 'poker', query: 'charity poker fundraiser', defaultVertical: 'charities' },
  { subreddit: 'poker', query: 'bar poker league', defaultVertical: 'bar_leagues' },
  { subreddit: 'poker', query: 'home game blind timer', defaultVertical: 'home_games' },
]);

const APP_STORE_HARVEST_FEEDS = Object.freeze([
  { appId: '1463376042', appName: 'PokerBros', defaultVertical: 'online_players', requireExplicitPokerTerm: false },
  { appId: '1529839330', appName: 'ClubGG', defaultVertical: 'online_players', requireExplicitPokerTerm: false },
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

function stripHtmlToPlainText(rawHtml) {
  return decodeBasicHtmlEntities(
    String(rawHtml || '')
      .replace(/<\s*(?:br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, '. ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim();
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

function buildSocialDbInsertRow(logicalDraft) {
  const dbVertical = toDbGrowthVertical(logicalDraft.vertical);
  const dbPlatform = toDbSocialPlatform(logicalDraft.platform);
  const dbSourceKind = toDbSocialSourceKind(logicalDraft.source_kind);
  const approvalDraft = buildGovernanceSafeSocialDraft(logicalDraft);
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
    whale_score: logicalDraft.whale_score,
    lead_tier: logicalDraft.lead_tier,
    urgency_tier: urgency.urgencyTier,
    event_month: logicalDraft.event_month ?? null,
    next_anniversary_remind_at: logicalDraft.next_anniversary_remind_at ?? null,
    search_query: logicalDraft.search_query,
    public_keyword_reply: logicalDraft.public_keyword_reply,
    outreach_message: draftedOrFallback(logicalDraft.outreach_message),
    prebuilt_asset_path: logicalDraft.prebuilt_asset_path,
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

async function persistHarvesterCronTelemetry(
  supabase,
  { sourceTelemetry, harvestedCount, upsertedCount, durationMs, recordedAt }
) {
  if (!supabase || typeof supabase.from !== 'function') return;
  try {
    const safeDurationMs = Math.max(0, Math.round(Number(durationMs) || 0));
    const zeroYieldCanary = [
      'app_store',
      'stackexchange',
      'hackernews',
      'rss_feed',
      'google_news',
      'bing_news',
      'youtube_creators',
    ].every((k) => Number(sourceTelemetry?.[k]?.fetched || 0) === 0);
    const q = supabase.from('cron_health_log');
    if (!q || typeof q.upsert !== 'function') return;
    const ups = q.upsert(
      {
        cron_name: 'growth-lead-harvester',
        last_run_at: recordedAt,
        last_status: 'success',
        last_duration_ms: safeDurationMs,
        error_message: null,
        metadata: {
          sourceTelemetry,
          harvestedCount,
          upsertedCount,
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
  const runStartedMs = Date.now();
  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();
  const candidates = [];
  const seenKey = new Set();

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

  // 1) Reddit OAuth + graceful public JSON / RSS fallback (4s bounded timeout)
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
  let redditFirstError = null;
  let redditLastStatus = null;

  for (const { feed, meta } of redditPayloads) {
    if (meta.httpStatus !== null) redditLastStatus = meta.httpStatus;
    if (meta.ok) redditAnyOk = true;
    else if (meta.status === 'blocked_403') redditAny403 = true;
    else if (meta.error && !redditFirstError) redditFirstError = meta.error;

    const children = Array.isArray(meta.json?.data?.children) ? meta.json.data.children : [];
    sourceTelemetry.reddit.fetched += children.length;

    for (const child of children) {
      const post = child?.data;
      if (!post || typeof post !== 'object') continue;
      const author = String(post.author || '').trim();
      if (!author || author === '[deleted]' || author.toLowerCase() === 'automoderator') continue;
      const rawText = [post.title, post.selftext].filter(Boolean).join(' ').trim().slice(0, 4000);
      if (!rawText || isAgilePlanningPokerNoise(rawText) || !HARVEST_RELEVANCE_RE.test(rawText)) continue;
      const cleanPostId = String(post.id || '').trim();
      const permalink =
        typeof post.permalink === 'string' && post.permalink.startsWith('/')
          ? `https://www.reddit.com${post.permalink}`
          : cleanPostId
            ? `https://www.reddit.com/r/${encodeURIComponent(feed.subreddit)}/comments/${encodeURIComponent(cleanPostId)}/`
            : '';
      const postUrl = sanitizeHttpUrl(permalink, 500);
      if (!postUrl) continue;

      const span = extractFirstRelevantVerbatimSpan(rawText);
      if (!span) continue;
      const quoteCheck = verifyVerbatimQuotes(rawText, { problem: [span] });
      if (!quoteCheck.ok) continue;

      const normalizedHandle = normalizeHandle(author);
      const dedupKey = `reddit|${normalizedHandle}|${postUrl}`;
      if (seenKey.has(dedupKey)) continue;
      seenKey.add(dedupKey);

      const vertical = inferHarvestVertical(rawText, feed.defaultVertical);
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

      candidates.push(
        buildSocialDbInsertRow({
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
          why_fit: `Hourly Reddit r/${feed.subreddit} match for "${feed.query}"`,
          whale_score: whaleScore,
          lead_tier: leadTier,
          event_month: eventMonth,
          next_anniversary_remind_at: nextAnniversaryRemindAt,
          search_query: feed.query,
          public_keyword_reply: drafted.publicKeywordReply,
          outreach_message: drafted.outreachMessage,
          prebuilt_asset_path: drafted.prebuilt_asset_path || drafted.prebuiltAssetPath,
        })
      );
      sourceTelemetry.reddit.accepted += 1;
    }
  }

  // Graceful Reddit RSS fallback when unauthenticated JSON was blocked
  if (!redditAnyOk && !redditOauthToken) {
    const rssFallback = await fetchTextWithMeta(fetchImpl, 'https://www.reddit.com/r/poker/new/.rss', {
      timeoutMs: 4000,
    });
    if (rssFallback.ok && rssFallback.text) {
      const rssEntries = parseRssOrAtomItems(rssFallback.text);
      if (rssEntries.length > 0) {
        redditAnyOk = true;
        redditLastStatus = rssFallback.httpStatus || 200;
        sourceTelemetry.reddit.fetched += rssEntries.length;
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
          if (seenKey.has(dedupKey)) continue;
          seenKey.add(dedupKey);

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
          candidates.push(
            buildSocialDbInsertRow({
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
            })
          );
          sourceTelemetry.reddit.accepted += 1;
        }
      }
    }
  }

  sourceTelemetry.reddit.durationMs = Date.now() - redditStartMs;
  sourceTelemetry.reddit.count = sourceTelemetry.reddit.accepted;
  sourceTelemetry.reddit.yield = sourceTelemetry.reddit.accepted;
  sourceTelemetry.reddit.httpStatus = redditLastStatus;
  sourceTelemetry.reddit.status = redditAnyOk ? 'ok' : redditAny403 ? 'blocked_403' : 'error';
  sourceTelemetry.reddit.lastSuccessAt = redditAnyOk ? nowIso : null;
  sourceTelemetry.reddit.error = redditAnyOk
    ? null
    : redditAny403
      ? 'reddit_datacenter_403'
      : redditFirstError || 'reddit_unavailable';
  sourceTelemetry.reddit.zeroYieldAnomaly =
    sourceTelemetry.reddit.status !== 'ok' || sourceTelemetry.reddit.fetched === 0;

  // 2) Parallel Cloud-Safe Harvesters: App Store + Poker.StackExchange + Hacker News Algolia + Public Poker RSS + News RSS + Creator YouTube Atom
  const [
    appStoreSection,
    stackExchangeSection,
    hackerNewsSection,
    rssSection,
    newsOrganizersSection,
    creatorYoutubeSection,
  ] = await Promise.all([
    // 2A: App Store Customer Reviews
    (async () => {
      const t0 = Date.now();
      const payloads = await Promise.all(
        APP_STORE_HARVEST_FEEDS.map(async (feed) => {
          const url = `https://itunes.apple.com/us/rss/customerreviews/id=${encodeURIComponent(feed.appId)}/sortBy=mostRecent/json`;
          const meta = await fetchJsonWithMeta(fetchImpl, url, { timeoutMs: 4000 });
          return { feed, meta };
        })
      );
      return { payloads, durationMs: Date.now() - t0 };
    })(),
    // 2B: Poker.StackExchange API
    fetchJsonWithMeta(
      fetchImpl,
      'https://api.stackexchange.com/2.3/questions?order=desc&sort=creation&site=poker&pagesize=25&filter=withbody',
      { timeoutMs: 4000 }
    ),
    // 2C: Hacker News Algolia API
    fetchJsonWithMeta(
      fetchImpl,
      'https://hn.algolia.com/api/v1/search_by_date?query=poker&tags=(story,ask_hn)&hitsPerPage=30',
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
    // 2E: Multi-Vertical Google News & Bing News RSS Organizer Harvesters
    harvestPublicNewsOrganizerLeads({
      fetchImpl,
      timeoutMs: 4000,
      referenceDate: refDate,
    }).catch(() => ({ ok: false, leads: [], telemetry: {} })),
    // 2F: Public Poker Creator YouTube Atom XML Harvester
    harvestPublicCreatorYoutubeLeads({
      fetchImpl,
      timeoutMs: 4000,
      referenceDate: refDate,
    }).catch(() => ({ ok: false, leads: [], telemetry: null })),
  ]);

  // Process 2A: App Store
  let appAnyOk = false;
  let appAny403 = false;
  let appFirstErr = null;
  let appHttpStatus = null;
  for (const { feed, meta } of appStoreSection.payloads) {
    if (meta.httpStatus !== null) appHttpStatus = meta.httpStatus;
    if (meta.ok) appAnyOk = true;
    else if (meta.status === 'blocked_403') appAny403 = true;
    else if (meta.error && !appFirstErr) appFirstErr = meta.error;

    const rawEntries = meta.json?.feed?.entry;
    const entries = Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [];
    sourceTelemetry.app_store.fetched += entries.length;

    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const rating = Number(entry?.['im:rating']?.label);
      if (!Number.isFinite(rating) || rating > 2) continue;
      const title = String(entry?.title?.label || '').trim();
      const content = String(entry?.content?.label || '').trim();
      const rawText = [title, content].filter(Boolean).join('. ').trim().slice(0, 4000);
      if (!rawText || isAgilePlanningPokerNoise(rawText) || !HARVEST_RELEVANCE_RE.test(rawText)) continue;
      if (feed.requireExplicitPokerTerm && !EXPLICIT_POKER_TERM_RE.test(rawText)) continue;

      const author = String(entry?.author?.name?.label || `${feed.appName}_reviewer`).trim().slice(0, 120);
      const reviewId = String(entry?.id?.label || '').trim();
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
      const reviewPublishedAt = entry?.updated?.label || null;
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
        buildSocialDbInsertRow({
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
        })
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
      buildSocialDbInsertRow({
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
      })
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
      buildSocialDbInsertRow({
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
      })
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
        buildSocialDbInsertRow({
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
        })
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

  const cappedCandidates = candidates.slice(0, 120);
  const candidateHandles = [...new Set(cappedCandidates.map((c) => c.normalized_handle))].slice(0, 100);
  const candidateUrls = [...new Set(cappedCandidates.map((c) => c.post_url))].slice(0, 100);

  const suppressedHandles = new Set();
  if (candidateHandles.length > 0) {
    try {
      const { data: supRows, error: supErr } = await supabase
        .from('growth_suppressions')
        .select('normalized_value')
        .eq('suppression_type', 'handle')
        // in-list: bounded max 80 harvested social handles
        .in('normalized_value', candidateHandles);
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
  if (candidateUrls.length > 0) {
    try {
      const { data: exUrlRows, error: exUrlErr } = await supabase
        .from('growth_social_leads')
        .select('post_url, normalized_handle')
        // in-list: bounded max 80 harvested post URLs
        .in('post_url', candidateUrls);
      if (!exUrlErr && Array.isArray(exUrlRows)) {
        for (const r of exUrlRows) {
          if (r?.post_url) existingUrls.add(r.post_url);
          if (r?.normalized_handle) existingHandles.add(`${r.normalized_handle}|${r.post_url}`);
        }
      }
    } catch {
      /* continue */
    }
  }

  const freshLeads = cappedCandidates.filter(
    (c) =>
      !suppressedHandles.has(c.normalized_handle) &&
      !existingUrls.has(c.post_url) &&
      !existingHandles.has(`${c.normalized_handle}|${c.post_url}`)
  );

  let insertedSocialCount = 0;
  if (!isDry && freshLeads.length > 0) {
    const toInsert = freshLeads.map((l) => ({ ...l, updated_at: nowIso }));
    const { data: insRows, error: insErr } = await supabase
      .from('growth_social_leads')
      .upsert(toInsert, { onConflict: 'platform,normalized_handle,post_url' })
      .select('id');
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
      const { data: retryRows, error: retryErr } = await supabase
        .from('growth_social_leads')
        .upsert([...fallbackByKey.values()], {
          onConflict: 'platform,normalized_handle,post_url',
        })
        .select('id');
      if (!retryErr && Array.isArray(retryRows)) {
        insertedSocialCount = retryRows.length;
      }
    }
  }

  if (!isDry) {
    await persistHarvesterCronTelemetry(supabase, {
      sourceTelemetry,
      harvestedCount: cappedCandidates.length,
      upsertedCount: insertedSocialCount,
      durationMs: Date.now() - runStartedMs,
      recordedAt: new Date().toISOString(),
    });
  }

  const since48hIso = new Date(refDate.getTime() - 48 * 60 * 60 * 1000).toISOString();
  const ownerContact = await resolveOwnerAlertContact(supabase);

  const [socialRecentRes, capturedUndigestedRes] = await Promise.all([
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_social_leads')
          .select(
            'id, ref_code, vertical, platform, author_handle, post_url, whale_score, quote_problem, quote_wish, prebuilt_asset_path, admin_notes, status, hourly_digest_included_at'
          )
          .neq('status', 'suppressed')
          .neq('platform', 'app_store')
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
            'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, dealer_referral_code, converted_user_id, triage_status, tool_config'
          )
          .is('parent_table_code', null)
          .is('tool_config->>hourlyDigestIncludedAt', null)
          .gte('created_at', since48hIso)
          .order('created_at', { ascending: false })
          .limit(40)
      )
      .catch(() => ({ data: [], error: null })),
  ]);

  const undigestedSocial = (
    !socialRecentRes?.error && Array.isArray(socialRecentRes?.data) ? socialRecentRes.data : []
  )
    .filter((r) => !isSocialLeadFilteredFromOwnerAlert(r))
    .map((r) => ({ raw: r, projected: projectSocialLeadRow(r) }))
    .filter(
      ({ projected }) =>
        !projected.hourly_digest_included_at && projected.platform !== 'app_store'
    )
    .slice(0, 30);

  const undigestedCaptured = (
    !capturedUndigestedRes?.error && Array.isArray(capturedUndigestedRes?.data) ? capturedUndigestedRes.data : []
  )
    .filter((r) => !isCapturedLeadFilteredFromOwnerAlert(r, ownerContact))
    .map((r) => ({ raw: r, projected: projectCapturedLeadRow(r) }))
    .filter(
      ({ projected }) =>
        !projected.hourly_digest_included_at && projected.triage_status !== 'suppressed'
    )
    .sort((a, b) => Number(b.projected.whale_score || 0) - Number(a.projected.whale_score || 0))
    .slice(0, 30);

  const dryReplyableFreshCount = isDry
    ? freshLeads.filter((l) => l.platform !== 'app_store' && !isSocialLeadFilteredFromOwnerAlert(l)).length
    : 0;
  const totalUndigested = undigestedSocial.length + undigestedCaptured.length + dryReplyableFreshCount;

  if (totalUndigested === 0) {
    return {
      ok: true,
      dry: isDry,
      dryRun: isDry,
      harvestedCandidates: cappedCandidates.length,
      insertedSocialCount,
      undigestedSocialCount: 0,
      undigestedCapturedCount: 0,
      highDemandRoomsCount: highDemandRooms.length,
      sourceTelemetry,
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
      undigestedSocialCount: undigestedSocial.length,
      undigestedCapturedCount: undigestedCaptured.length,
      highDemandRoomsCount: highDemandRooms.length,
      sourceTelemetry,
      digestSent: false,
      reason: 'dry_run',
    };
  }

  if (!force && !inSendHours(null, refDate)) {
    return {
      ok: true,
      dry: false,
      dryRun: false,
      harvestedCandidates: cappedCandidates.length,
      insertedSocialCount,
      undigestedSocialCount: undigestedSocial.length,
      undigestedCapturedCount: undigestedCaptured.length,
      highDemandRoomsCount: highDemandRooms.length,
      sourceTelemetry,
      digestSent: false,
      reason: 'held_quiet_hours',
    };
  }

  const emailedCaptured = undigestedCaptured.slice(0, 15);
  const emailedSocial = undigestedSocial.slice(0, 15);
  const batchIdsSig = [
    ...emailedCaptured.map(({ raw }) => `c:${raw.id}`),
    ...emailedSocial.map(({ raw }) => `s:${raw.id}`),
  ].join('|');
  const batchHash = createHash('sha256').update(batchIdsSig).digest('hex').slice(0, 12);

  const digestCrmPath = `/admin/growth-leads?tab=${undigestedCaptured.length > 0 ? 'captured' : 'outreach'}`;
  const crmUrl = buildPublicUrl(digestCrmPath);
  const notifyRes = await deliverOwnerNotification(
    supabase,
    {
      userId: OWNER_USER_ID,
      type: 'system',
      title: `Hourly Lead Delta: ${totalUndigested} New Poker Lead${totalUndigested === 1 ? '' : 's'}`,
      body: `${undigestedCaptured.length} Inbound Funnel Lead(s), ${undigestedSocial.length} Public Intent Thread(s), ${highDemandRooms.length} High-Demand Unclaimed Room(s).`,
      url: digestCrmPath,
      tag: `growth-hourly-delta-${nowIso.slice(0, 13)}-${batchHash}`,
      data: {
        source: 'growth-hourly-harvester',
        undigestedCaptured: undigestedCaptured.length,
        undigestedSocial: undigestedSocial.length,
      },
    },
    notifyFn
  );

  let emailSent = false;

  if (
    ownerContact.email &&
    !(await isContactSuppressed(supabase, ownerContact.email, null))
  ) {
    const capturedRowsHtml = emailedCaptured
      .map(({ projected: c }) => {
        const triage = buildOwnerTriageActionUrls('captured', c.id);
        const leadCrmUrl = buildPublicUrl(
          `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(String(c.id))}`
        );
        const label = sanitizeDashes(
          c.organization_name || c.matched_venue_name || c.display_name || c.table_code || 'Organizer'
        );
        return [
          '<div style="background:#081121;border:1px solid #1e3a5f;padding:12px 14px;margin-bottom:10px;">',
          `<div style="font-size:14px;font-weight:800;color:#f8fafc;">${escapeHtml(label)} (Score ${Number(c.whale_score || 68)} | ${escapeHtml(c.vertical)})</div>`,
          `<div style="font-size:12px;color:#cbd5e1;margin:4px 0 8px;">${escapeHtml([c.email, c.phone_e164, c.city, c.state].filter(Boolean).join(' | '))}</div>`,
          `<a href="${escapeHtml(leadCrmUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Open Lead</a>`,
          `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#34d399;font-size:12px;font-weight:700;margin-right:10px;">Mark Contacted</a>`,
          `<a href="${escapeHtml(triage.vipStarredUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Star VIP</a>`,
          `<a href="${escapeHtml(triage.snooze7dUrl)}" style="color:#cbd5e1;font-size:12px;margin-right:10px;">Snooze 7d</a>`,
          `<a href="${escapeHtml(triage.suppressUrl)}" style="color:#f87171;font-size:12px;">Suppress</a>`,
          '</div>',
        ].join('');
      })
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
          `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#34d399;font-size:12px;font-weight:700;margin-right:10px;">Mark Contacted</a>`,
          `<a href="${escapeHtml(triage.vipStarredUrl)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Star VIP</a>`,
          `<a href="${escapeHtml(triage.snooze7dUrl)}" style="color:#cbd5e1;font-size:12px;margin-right:10px;">Snooze 7d</a>`,
          `<a href="${escapeHtml(triage.suppressUrl)}" style="color:#f87171;font-size:12px;">Suppress</a>`,
          '</div>',
        ].join('');
      })
      .join('');

    const renderedCount = emailedCaptured.length + emailedSocial.length;
    const subject = `Hourly Poker Lead Delta (${renderedCount} Ready) - Smarter.Poker`;
    const html = [
      '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:26px 22px;max-width:640px;margin:0 auto;border:1px solid #1d4ed8;">',
      '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">HOURLY LEAD HARVESTER DELTA</div>',
      `<h1 style="font-size:20px;margin:10px 0 14px;color:#f8fafc;">${renderedCount} Qualified Lead${renderedCount === 1 ? '' : 's'} Ready For Review</h1>`,
      capturedRowsHtml ? `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Inbound Tool &amp; Whale Captures (${emailedCaptured.length})</h2>${capturedRowsHtml}` : '',
      socialRowsHtml ? `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Public Intent Threads (${emailedSocial.length})</h2>${socialRowsHtml}` : '',
      `<p style="margin:16px 0;"><a href="${escapeHtml(crmUrl)}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#f8fafc;font-weight:700;font-size:14px;text-decoration:none;">Open Growth Leads Command Center</a></p>`,
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `Hourly Delta Digest (Sent Only When New Undigested Leads Exist). <a href="${escapeHtml(crmUrl)}" style="color:#38bdf8;">Manage In Growth Leads CRM</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const textLines = [
      'SMARTER.POKER HOURLY LEAD DELTA',
      `${renderedCount} Qualified Lead(s) Ready For Review`,
      '',
      ...emailedCaptured.map(({ projected: c }) => {
        const triage = buildOwnerTriageActionUrls('captured', c.id);
        return sanitizeDashes(
          `- [Inbound ${c.vertical}] ${c.organization_name || c.display_name || c.table_code} (Score ${c.whale_score || 68}) | Contacted: ${triage.contactedUrl}`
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
      idempotencyKey: `growth-hourly-delta-${nowIso.slice(0, 13)}-${batchHash}`,
      fetchImpl,
    });
    emailSent = Boolean(mailRes?.ok);
  }

  const canMarkDigested = emailSent === true || (!ownerContact.email && Boolean(notifyRes?.ok));
  if (canMarkDigested) {
    for (const { raw } of emailedSocial) {
      const nextNotes = serializeSocialLeadMeta(raw.admin_notes, {
        hourlyDigestIncludedAt: nowIso,
      });
      const { data: sUpd, error: sErr } = await supabase
        .from('growth_social_leads')
        .update({
          hourly_digest_included_at: nowIso,
          admin_notes: nextNotes,
          updated_at: nowIso,
        })
        .eq('id', raw.id)
        .select('id');
      if (sErr) void sUpd;
    }

    for (const { raw } of emailedCaptured) {
      const nextTc = {
        ...(raw.tool_config && typeof raw.tool_config === 'object' ? raw.tool_config : {}),
        hourlyDigestIncludedAt: nowIso,
      };
      const { data: cUpd, error: cErr } = await supabase
        .from('growth_captured_leads')
        .update({ tool_config: nextTc, updated_at: nowIso })
        .eq('id', raw.id)
        .select('id');
      if (cErr) void cUpd;
    }
  }

  return {
    ok: true,
    dry: false,
    dryRun: false,
    harvestedCandidates: cappedCandidates.length,
    insertedSocialCount,
    undigestedSocialCount: undigestedSocial.length,
    undigestedCapturedCount: undigestedCaptured.length,
    emailedSocialCount: canMarkDigested ? emailedSocial.length : 0,
    emailedCapturedCount: canMarkDigested ? emailedCaptured.length : 0,
    highDemandRoomsCount: highDemandRooms.length,
    sourceTelemetry,
    digestSent: Boolean(emailSent || notifyRes?.ok),
    emailSent,
    bellOk: Boolean(notifyRes?.ok),
  };
}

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
      'id, venue_name, contact_name, email, phone, city, state, table_count, current_system, status, source, demo_scheduled_at, next_follow_up, notes, created_at, updated_at'
    ),
    safeSelect(
      'commander_dealer_marketplace',
      'id, dealer_id, name, service_area, games_offered, hourly_rate, rating, status, verified, created_at'
    ),
    safeSelect(
      'commander_equipment_rentals',
      'id, vendor_id, name, category, service_area, daily_rate, weekly_rate, available, created_at'
    ),
    safeSelect(
      'commander_home_groups',
      'id, name, club_code, city, state, member_count, max_players, games_hosted, frequency, default_game_type, is_charity, charity_beneficiary, is_active, last_activity_at, created_at'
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
  const commanderLeads = toCleanArray(cmdLeadsRes).filter(
    (r) => !isSyntheticOrInternalLeadContact({ email: r?.email })
  );
  const onboardingLeads = toCleanArray(onboardingRes).filter(
    (r) =>
      !isSyntheticOrInternalLeadContact({
        email: r?.email,
        displayName: r?.contact_name,
        organizationName: r?.venue_name,
      })
  );
  const dealerMarketplace = toCleanArray(dealersRes);
  const equipmentRentals = toCleanArray(rentalsRes);
  const homeGroups = toCleanArray(homeGroupsRes);
  const activeVendorRfps = toCleanArray(vendorRfpsRes)
    .filter(
      (r) =>
        r?.vendor_rfp_requested === true &&
        r?.triage_status !== 'suppressed' &&
        !r?.tool_config?.isSyntheticProbe &&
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
  const cleanState =
    typeof leadRow?.state === 'string' && /^[A-Za-z]{2}$/.test(leadRow.state.trim())
      ? leadRow.state.trim().toUpperCase()
      : null;
  const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();

  if (!supabase || typeof supabase.from !== 'function') {
    return {
      requested: true,
      state: cleanState,
      matchedVendorsCount: 0,
      matchedDealersCount: 0,
    };
  }

  const matchesStateText = (areaText) => {
    if (!cleanState) return true;
    const raw = String(areaText || '').toUpperCase();
    if (!raw) return false;
    return new RegExp(`(?:^|[^A-Z])${cleanState}(?:$|[^A-Z])`).test(raw);
  };

  const [capturedVendorsRes, dealerAmbassadorsRes, equipRentalsRes, dealerMarketRes] =
    await Promise.all([
      Promise.resolve()
        .then(() => {
          let q = supabase
            .from('growth_captured_leads')
            .select('id, state, vertical, triage_status, email, display_name, organization_name');
          if (typeof q.eq === 'function') q = q.eq('vertical', 'casino_vendors');
          if (typeof q.neq === 'function') q = q.neq('triage_status', 'suppressed');
          if (cleanState && typeof q.eq === 'function') q = q.eq('state', cleanState);
          return typeof q.limit === 'function' ? q.limit(10) : q;
        })
        .catch(() => ({ data: [], error: null })),
      Promise.resolve()
        .then(() => {
          let q = supabase
            .from('growth_dealer_ambassadors')
            .select('id, dealer_code, home_state');
          if (cleanState && typeof q.eq === 'function') q = q.eq('home_state', cleanState);
          return typeof q.limit === 'function' ? q.limit(10) : q;
        })
        .catch(() => ({ data: [], error: null })),
      Promise.resolve()
        .then(() => {
          const q = supabase
            .from('commander_equipment_rentals')
            .select('id, name, service_area, available');
          return typeof q.limit === 'function' ? q.limit(10) : q;
        })
        .catch(() => ({ data: [], error: null })),
      Promise.resolve()
        .then(() => {
          const q = supabase
            .from('commander_dealer_marketplace')
            .select('id, name, service_area, status, verified');
          return typeof q.limit === 'function' ? q.limit(10) : q;
        })
        .catch(() => ({ data: [], error: null })),
    ]);

  const capturedVendors = (
    !capturedVendorsRes?.error && Array.isArray(capturedVendorsRes?.data)
      ? capturedVendorsRes.data
      : []
  ).filter(
    (r) =>
      r?.id !== leadRow?.id &&
      r?.vertical === 'casino_vendors' &&
      r?.triage_status !== 'suppressed' &&
      (!cleanState || String(r?.state || '').trim().toUpperCase() === cleanState) &&
      !isSyntheticOrInternalLeadContact({
        email: r?.email,
        displayName: r?.display_name,
        organizationName: r?.organization_name,
      })
  );

  const equipmentRentals = (
    !equipRentalsRes?.error && Array.isArray(equipRentalsRes?.data) ? equipRentalsRes.data : []
  ).filter((r) => r?.available !== false && matchesStateText(r?.service_area));

  const dealerAmbassadors = (
    !dealerAmbassadorsRes?.error && Array.isArray(dealerAmbassadorsRes?.data)
      ? dealerAmbassadorsRes.data
      : []
  ).filter(
    (r) =>
      !String(r?.dealer_code || '').toUpperCase().startsWith('CREATOR-') &&
      (!cleanState || String(r?.home_state || '').trim().toUpperCase() === cleanState)
  );

  const dealerMarketplace = (
    !dealerMarketRes?.error && Array.isArray(dealerMarketRes?.data) ? dealerMarketRes.data : []
  ).filter((r) => r?.status !== 'inactive' && matchesStateText(r?.service_area));

  const matchedVendorsCount = capturedVendors.length + equipmentRentals.length;
  const matchedDealersCount = dealerAmbassadors.length + dealerMarketplace.length;

  if (leadRow?.id) {
    try {
      const upd = supabase
        .from('growth_captured_leads')
        .update({
          vendor_rfp_requested: true,
          vendor_rfp_matched_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', leadRow.id)
        .select('id');
      const op = upd && typeof upd.limit === 'function' ? upd.limit(1) : upd;
      await Promise.resolve(op).catch(() => null);
    } catch {
      /* fail-soft RFP stamp */
    }
  }

  const isSynthetic =
    Boolean(leadRow?.tool_config?.isSyntheticProbe) ||
    isSyntheticOrInternalLeadContact({
      email: leadRow?.email,
      displayName: leadRow?.display_name,
      organizationName: leadRow?.organization_name,
      userId: leadRow?.converted_user_id,
      ownerUserId: OWNER_USER_ID,
    });

  if (!skipOwnerAlert && !isSynthetic && leadRow?.id) {
    await sendInstantOwnerWhaleAlert(supabase, leadRow, {
      reason: 'vendor_rfp',
      fetchImpl,
      notifyFn,
    }).catch(() => null);
  }

  return {
    requested: true,
    state: cleanState,
    matchedVendorsCount,
    matchedDealersCount,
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
    const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);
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
          .is('morning_playbook_included_at', null)
          .order('whale_score', { ascending: false })
          .limit(30)
      )
      .catch(() => ({ data: [], error: null })),
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_social_leads')
          .select('id, author_handle, platform, vertical, city, state, event_month, next_anniversary_remind_at, whale_score, post_url')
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
  ]);

  const topWhales = (!whalesRes?.error && Array.isArray(whalesRes?.data) ? whalesRes.data : [])
    .filter((raw) => !isCapturedLeadFilteredFromOwnerAlert(raw, ownerContact))
    .map(projectCapturedLeadRow)
    .filter((r) => {
      if (!['new', 'vip_starred'].includes(r.triage_status)) return false;
      if (!r.triage_snoozed_until) return true;
      const snoozeMs = Date.parse(r.triage_snoozed_until);
      return !Number.isFinite(snoozeMs) || snoozeMs <= nowMs;
    })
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
      ({ projected }) =>
        !projected.morning_playbook_included_at && projected.platform !== 'app_store'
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
    .filter((c) => !isSocialLeadFilteredFromOwnerAlert(c));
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
              `<div style="background:#081121;border:1px solid #1e293b;padding:10px 14px;margin-bottom:8px;font-size:12px;color:#cbd5e1;"><div style="font-weight:800;color:#f8fafc;">[${escapeHtml(b.kind === 'series' ? '30-90d Series' : 'Unclaimed Room')}] ${escapeHtml(b.name)} (${escapeHtml([b.city, b.state].filter(Boolean).join(', ') || 'US')})</div><div style="margin:4px 0;">${escapeHtml(b.outreachPitch)}</div><a href="${escapeHtml(b.fullClaimUrl)}" style="color:#34d399;font-weight:700;">Open Pre-Filled Claim Link</a></div>`
          )
          .join('')
      : '<div style="font-size:12px;color:#94a3b8;">No First-Party B2B Venue Or Series Opportunities Found.</div>';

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
              `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#34d399;font-size:12px;font-weight:700;margin-right:10px;">Mark Contacted</a>`,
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
                ? '<span style="display:inline-block;padding:2px 8px;margin-right:8px;background:#10b981;color:#060d1a;font-size:11px;font-weight:900;">[URGENT-TONIGHT]</span>'
                : uRank === 1
                  ? '<span style="display:inline-block;padding:2px 8px;margin-right:8px;background:#1d4ed8;color:#f8fafc;font-size:11px;font-weight:800;">[THIS-WEEKEND]</span>'
                  : '';
            return [
              '<div style="background:#081121;border:1px solid #1e293b;padding:12px 14px;margin-bottom:8px;">',
              `<div style="font-size:13px;font-weight:800;color:#f8fafc;">${urgencyBadgeHtml}@${escapeHtml(d.author_handle)} (${escapeHtml(d.platform)} | Score ${Number(d.whale_score || 60)})</div>`,
              `<div style="font-size:12px;color:#cbd5e1;margin:6px 0;">${escapeHtml(draft)}</div>`,
              `<a href="${escapeHtml(d.post_url)}" style="color:#38bdf8;font-size:12px;font-weight:700;margin-right:10px;">Open Thread</a>`,
              `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#34d399;font-size:12px;margin-right:10px;">Mark Contacted</a>`,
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
              `<a href="${escapeHtml(triage.contactedUrl)}" style="color:#34d399;font-weight:700;margin-left:8px;">Mark Contacted</a>`,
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
      harvesterSummaryHtml,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Top-10 Uncontacted Whale Organizers</h2>${whalesHtml}`,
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

  const resolvedKey =
    (typeof row.contact_key === 'string' && row.contact_key.trim()) ||
    (cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`);
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);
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
      `<a href="${escapeHtml(confirmUrl)}" style="display:inline-block;padding:11px 18px;margin:0 10px 10px 0;background:#10b981;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Confirm My Seat</a>`,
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
  const resolvedKey =
    (typeof host.contact_key === 'string' && host.contact_key.trim()) ||
    (cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`);
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);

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
      `<a href="${escapeHtml(oneTapRolloverUrl)}" style="display:inline-block;padding:12px 18px;margin:0 10px 10px 0;background:#10b981;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Schedule Next Week&#39;s Game &amp; Blast Roll-Call</a>`,
      `<a href="${escapeHtml(publicRecapUrl)}" style="display:inline-block;padding:12px 18px;margin:0 0 10px 0;background:#1d4ed8;color:#f8fafc;font-weight:700;font-size:14px;text-decoration:none;">Open Public Night Recap</a>`,
      '</div>',
      '<div style="background:#081121;border:1px solid #1e3a5f;padding:16px;margin-bottom:18px;">',
      `<p style="margin:0 0 12px;font-size:14px;"><strong>1. Schedule Next Week&#39;s Game &amp; Blast Roll-Call:</strong><br><a href="${escapeHtml(oneTapRolloverUrl)}" style="color:#34d399;font-weight:700;">${escapeHtml(oneTapRolloverUrl)}</a></p>`,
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
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);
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
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);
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
    `<a href="${escapeHtml(signupUrl)}" style="display:inline-block;padding:11px 18px;margin:0 0 10px 0;background:#10b981;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Claim Lifetime Player Stats</a>`,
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
  const resolvedKey =
    (typeof lead.contact_key === 'string' && lead.contact_key.trim()) ||
    (cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`);
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);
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
      `<a href="${escapeHtml(resumeUrl)}" style="display:inline-block;padding:12px 18px;background:#10b981;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Resume My ${escapeHtml(cfg.label)} Setup</a>`,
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
        'id, table_code, parent_table_code, email, phone_e164, sms_opt_in, online_opt_in, contact_key, display_name, organization_name, converted_user_id, triage_status, tool_config'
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
    if (!player || player.triage_status === 'suppressed' || player.tool_config?.isSyntheticProbe) {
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
    const resolvedKey =
      (typeof player.contact_key === 'string' && player.contact_key.trim()) ||
      (cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`);
    const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);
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
        `<div style="margin:0 0 20px;"><a href="${escapeHtml(clubArenaRescueUrl)}" style="display:inline-block;padding:12px 18px;background:#10b981;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Join Private Online Rescue Table</a></div>`,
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

  let rosterRows = [];
  try {
    const { data, error } = await supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, vertical, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, event_date, seat_status, converted_user_id, triage_status, tool_config'
      )
      .eq('parent_table_code', cleanCode)
      .limit(150);
    if (!error && Array.isArray(data)) {
      rosterRows = data;
    }
  } catch {
    rosterRows = [];
  }

  const nowIso = new Date().toISOString();
  let rollCallsQueued = 0;
  let emailsSent = 0;
  let smsSent = 0;

  for (const player of rosterRows) {
    if (!player?.id || player.triage_status === 'suppressed' || player.tool_config?.isSyntheticProbe) {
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
    try {
      const upd = supabase
        .from('growth_captured_leads')
        .update({
          event_date: nextEventDate,
          seat_status: nextSeatStatus,
          rollcall_reminded_at: sendMessages ? nowIso : null,
          recap_sent_at: null,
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

    if (sendMessages) {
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
    }
  }

  return { rollCallsQueued, emailsSent, smsSent };
}

export async function runGrowthEventLifecycle(
  supabase,
  {
    dryRun = false,
    now = new Date(),
    fetchImpl = globalThis.fetch,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'Database Service Unavailable' };
  }

  const lifecycleStartedMs = Date.now();
  const refDate = now instanceof Date ? now : new Date(now);
  if (!dryRun && !inSendHours(null, refDate)) {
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

  const [
    { data: rollcallRows, error: rollErr },
    { data: recapRows, error: recapErr },
    step1RecoveryRes,
    nurtureD2Res,
    nurtureD7Res,
    guestByDateRes,
  ] = await Promise.all([
    supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, vertical, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, event_date, seat_status, rollcall_reminded_at, triage_status, tool_config'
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
        'id, table_code, parent_table_code, vertical, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, event_date, expected_players, recap_sent_at, triage_status, tool_config'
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
            'id, table_code, parent_table_code, vertical, role_type, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, step_completed, step1_recovery_sent_at, event_date, converted_user_id, triage_status, tool_config, created_at'
          )
          .eq('step_completed', 1)
          .is('step1_recovery_sent_at', null)
          .is('event_date', null);
        if (typeof q.neq === 'function') q = q.neq('triage_status', 'suppressed');
        if (typeof q.not === 'function') {
          q = q.not('role_type', 'in', '("table_player","player","sponsor")');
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
          .select('id, table_code, vertical, email, phone_e164, contact_key, display_name, step_completed, converted_user_id, triage_status, tool_config')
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
          .select('id, table_code, vertical, email, phone_e164, contact_key, display_name, step_completed, converted_user_id, triage_status, tool_config')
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
          .select('id, table_code, parent_table_code, vertical, email, phone_e164, contact_key, display_name, event_date, converted_user_id, triage_status, tool_config')
          .not('parent_table_code', 'is', null)
          .is('converted_user_id', null)
          .is('tool_config->>guestRecapSentAt', null)
          .eq('event_date', yesterdayIso)
          .limit(50)
      )
      .catch(() => ({ data: [], error: null })),
  ]);

  if (rollErr || recapErr) {
    return {
      ok: false,
      error: (rollErr || recapErr)?.message || 'Lifecycle Query Failed',
    };
  }

  const eligibleRollcalls = (Array.isArray(rollcallRows) ? rollcallRows : []).filter(
    (r) =>
      r?.event_date &&
      r.event_date >= todayIso &&
      r.event_date <= tomorrowIso &&
      !r?.tool_config?.isSyntheticProbe &&
      r?.triage_status !== 'suppressed'
  );
  const eligibleRecaps = (Array.isArray(recapRows) ? recapRows : []).filter(
    (r) => !r?.tool_config?.isSyntheticProbe && r?.triage_status !== 'suppressed'
  );
  const NON_ORGANIZER_RECOVERY_ROLES = new Set(['table_player', 'player', 'sponsor']);
  const eligibleStep1Recovery = (
    !step1RecoveryRes?.error && Array.isArray(step1RecoveryRes?.data) ? step1RecoveryRes.data : []
  )
    .filter((r) => {
      if (!r?.id || Number(r.step_completed) !== 1) return false;
      if (r.step1_recovery_sent_at || r.event_date) return false;
      if (r.triage_status === 'suppressed' || r.tool_config?.triageStatus === 'suppressed') {
        return false;
      }
      if (r.tool_config?.isSyntheticProbe === true) return false;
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

  const eligibleNurtureD2 = (
    !nurtureD2Res?.error && Array.isArray(nurtureD2Res?.data) ? nurtureD2Res.data : []
  ).filter(
    (r) =>
      typeof r?.email === 'string' &&
      r.email.includes('@') &&
      !r?.tool_config?.nurtureD2SentAt &&
      !r?.tool_config?.isSyntheticProbe &&
      r?.triage_status !== 'suppressed' &&
      r?.tool_config?.triageStatus !== 'suppressed'
  );
  const eligibleNurtureD7 = (
    !nurtureD7Res?.error && Array.isArray(nurtureD7Res?.data) ? nurtureD7Res.data : []
  ).filter(
    (r) =>
      typeof r?.email === 'string' &&
      r.email.includes('@') &&
      !r?.tool_config?.nurtureD7SentAt &&
      !r?.tool_config?.isSyntheticProbe &&
      r?.triage_status !== 'suppressed' &&
      r?.tool_config?.triageStatus !== 'suppressed'
  );

  const guestMap = new Map();
  for (const g of !guestByDateRes?.error && Array.isArray(guestByDateRes?.data) ? guestByDateRes.data : []) {
    if (
      g?.id &&
      g?.parent_table_code &&
      typeof g.email === 'string' &&
      g.email.includes('@') &&
      !g?.tool_config?.guestRecapSentAt &&
      !g?.tool_config?.isSyntheticProbe &&
      g?.triage_status !== 'suppressed'
    ) {
      guestMap.set(g.id, g);
    }
  }
  const hostCodesYesterday = [...new Set(eligibleRecaps.map((h) => h.table_code).filter(Boolean))].slice(0, 50);
  if (hostCodesYesterday.length > 0) {
    try {
      const { data: hostGuests, error: hgErr } = await supabase
        .from('growth_captured_leads')
        .select('id, table_code, parent_table_code, vertical, email, phone_e164, contact_key, display_name, converted_user_id, triage_status, tool_config')
        // in-list: bounded max 50 host table codes from yesterday's recaps
        .in('parent_table_code', hostCodesYesterday)
        .is('converted_user_id', null)
        .is('tool_config->>guestRecapSentAt', null)
        .limit(80);
      if (!hgErr && Array.isArray(hostGuests)) {
        for (const g of hostGuests) {
          if (
            g?.id &&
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
    return {
      ok: true,
      dryRun: true,
      chicagoDate: todayIso,
      rollcallCandidates: eligibleRollcalls.length,
      recapCandidates: eligibleRecaps.length,
      step1RecoveryCandidates: eligibleStep1Recovery.length,
      step1RecoveryNudgesSent: 0,
      nurtureD2Candidates: eligibleNurtureD2.length,
      nurtureD7Candidates: eligibleNurtureD7.length,
      guestRecapCandidates: eligibleGuestRecaps.length,
      rollcallEmailsSent: 0,
      rollcallSmsSent: 0,
      recapEmailsSent: 0,
      nurtureD2EmailsSent: 0,
      nurtureD7EmailsSent: 0,
      guestRecapEmailsSent: 0,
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
    rollcallCandidates: eligibleRollcalls.length,
    rollcallClaimed,
    rollcallEmailsSent,
    rollcallSmsSent,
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
  };
}
