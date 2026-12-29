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

import { createHash } from 'node:crypto';
import { OWNER_USER_ID } from '../acquisition/ownerNewUserAlert.mjs';
import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { POSTAL_ADDRESS as CANONICAL_POSTAL_ADDRESS } from '../email/postalAddress.mjs';
import { inSendHours } from '../promoCampaigns/sendRules.mjs';
import { guardSmsSend } from '../smsSendGuard.mjs';
import { isPushConfigured, sendWebPush } from '../push/web-push.js';
import {
  VERTICAL_CONFIG,
  buildGovernanceSafeSocialDraft,
  buildPoweredByOrganizerUrl,
  detectEventMonthAndAnniversary,
  detectSocialLeadUrgency,
  draftLeadMessages,
  generateRefCode,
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
  verifyVerbatimQuotes,
} from './pokerLeadEngine.mjs';
import {
  issueGrowthUnsubscribeToken,
  issueOwnerLeadTriageToken,
  issueRollCallRsvpToken,
} from './pokerLeadTokens.server.mjs';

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

const HARVEST_RELEVANCE_RE =
  /\b(poker|holdem|hold'em|plo|event|clock|timer|club|rsvp|waitlist|tournament|fundraiser|charity|bar\s*league|home\s*game)\b/i;

const EXPLICIT_POKER_TERM_RE =
  /\b(poker|holdem|hold'em|plo|omaha|texas\s*hold|card\s*room|card\s*game|casino\s*night|blind\s*(?:clock|timer|level))\b/i;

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
  const text = String(rawText || '');
  if (/\b(charity|fundraiser|nonprofit|501c3|vfw|rotary|elks)\b/i.test(text)) return 'charities';
  if (/\b(bar\s*poker|pub\s*poker|bar\s*league|tavern)\b/i.test(text)) return 'bar_leagues';
  if (/\b(pokeratlas|waitlist|card\s*room|poker\s*room|floor\s*manager)\b/i.test(text)) return 'poker_clubs';
  if (/\b(twitch|youtube|streamer|poker\s*vlog|viewer\s*game)\b/i.test(text)) return 'creators';
  return fallback;
}

async function fetchJsonBounded(fetchImpl, url, timeoutMs = 4500) {
  if (typeof fetchImpl !== 'function') return null;
  try {
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SmarterPokerGrowthHarvester/1.0 (+https://smarter.poker)',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp || !resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

function buildSocialDbInsertRow(logicalDraft) {
  const dbVertical = toDbGrowthVertical(logicalDraft.vertical);
  const dbPlatform = toDbSocialPlatform(logicalDraft.platform);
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
    source_kind: logicalDraft.source_kind,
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
    outreach_message: logicalDraft.outreach_message,
    prebuilt_asset_path: logicalDraft.prebuilt_asset_path,
    admin_notes: adminNotes,
  };
}

export async function runHourlyPublicLeadHarvesterAndDigest(
  supabase,
  {
    dry = false,
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'Database Service Unavailable' };
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const nowIso = refDate.toISOString();
  const candidates = [];
  const seenKey = new Set();

  const redditPayloads = await Promise.all(
    REDDIT_HARVEST_FEEDS.map(async (feed) => {
      const url = `https://www.reddit.com/r/${encodeURIComponent(feed.subreddit)}/search.json?q=${encodeURIComponent(feed.query)}&restrict_sr=1&sort=new&t=week&limit=8`;
      const json = await fetchJsonBounded(fetchImpl, url, 4500);
      return { feed, json };
    })
  );

  for (const { feed, json } of redditPayloads) {
    const children = Array.isArray(json?.data?.children) ? json.data.children : [];
    for (const child of children) {
      const post = child?.data;
      if (!post || typeof post !== 'object') continue;
      const author = String(post.author || '').trim();
      if (!author || author === '[deleted]' || author.toLowerCase() === 'automoderator') continue;
      const rawText = [post.title, post.selftext].filter(Boolean).join(' ').trim().slice(0, 4000);
      if (!rawText || !HARVEST_RELEVANCE_RE.test(rawText)) continue;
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
    }
  }

  const appStorePayloads = await Promise.all(
    APP_STORE_HARVEST_FEEDS.map(async (feed) => {
      const url = `https://itunes.apple.com/us/rss/customerreviews/id=${encodeURIComponent(feed.appId)}/sortBy=mostRecent/json`;
      const json = await fetchJsonBounded(fetchImpl, url, 4500);
      return { feed, json };
    })
  );

  for (const { feed, json } of appStorePayloads) {
    const rawEntries = json?.feed?.entry;
    const entries = Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [];
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const rating = Number(entry?.['im:rating']?.label);
      if (!Number.isFinite(rating) || rating > 2) continue;
      const title = String(entry?.title?.label || '').trim();
      const content = String(entry?.content?.label || '').trim();
      const rawText = [title, content].filter(Boolean).join('. ').trim().slice(0, 4000);
      if (!rawText || !HARVEST_RELEVANCE_RE.test(rawText)) continue;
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
    }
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

  const cappedCandidates = candidates.slice(0, 80);
  const candidateHandles = [...new Set(cappedCandidates.map((c) => c.normalized_handle))].slice(0, 80);
  const candidateUrls = [...new Set(cappedCandidates.map((c) => c.post_url))].slice(0, 80);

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
  if (!dry && freshLeads.length > 0) {
    const toInsert = freshLeads.map((l) => ({ ...l, updated_at: nowIso }));
    const { data: insRows, error: insErr } = await supabase
      .from('growth_social_leads')
      .upsert(toInsert, { onConflict: 'platform,normalized_handle,post_url' })
      .select('id');
    if (!insErr && Array.isArray(insRows)) {
      insertedSocialCount = insRows.length;
    }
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

  const dryReplyableFreshCount = dry
    ? freshLeads.filter((l) => l.platform !== 'app_store' && !isSocialLeadFilteredFromOwnerAlert(l)).length
    : 0;
  const totalUndigested = undigestedSocial.length + undigestedCaptured.length + dryReplyableFreshCount;

  if (totalUndigested === 0) {
    return {
      ok: true,
      dry,
      harvestedCandidates: cappedCandidates.length,
      insertedSocialCount,
      undigestedSocialCount: 0,
      undigestedCapturedCount: 0,
      highDemandRoomsCount: highDemandRooms.length,
      digestSent: false,
      reason: 'zero_new_leads',
    };
  }

  if (dry) {
    return {
      ok: true,
      dry: true,
      harvestedCandidates: cappedCandidates.length,
      freshCandidates: freshLeads.length,
      undigestedSocialCount: undigestedSocial.length,
      undigestedCapturedCount: undigestedCaptured.length,
      highDemandRoomsCount: highDemandRooms.length,
      digestSent: false,
      reason: 'dry_run',
    };
  }

  if (!inSendHours(null, refDate)) {
    return {
      ok: true,
      dry: false,
      harvestedCandidates: cappedCandidates.length,
      insertedSocialCount,
      undigestedSocialCount: undigestedSocial.length,
      undigestedCapturedCount: undigestedCaptured.length,
      highDemandRoomsCount: highDemandRooms.length,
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
    harvestedCandidates: cappedCandidates.length,
    insertedSocialCount,
    undigestedSocialCount: undigestedSocial.length,
    undigestedCapturedCount: undigestedCaptured.length,
    emailedSocialCount: canMarkDigested ? emailedSocial.length : 0,
    emailedCapturedCount: canMarkDigested ? emailedCaptured.length : 0,
    highDemandRoomsCount: highDemandRooms.length,
    digestSent: Boolean(emailSent || notifyRes?.ok),
    emailSent,
    bellOk: Boolean(notifyRes?.ok),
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
    referenceDate = new Date(),
    fetchImpl = globalThis.fetch,
    notifyFn = null,
  } = {}
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, error: 'Database Service Unavailable' };
  }

  const refDate = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  if (!dry && !isWithinMorningPlaybookWindowCt(refDate)) {
    return {
      ok: true,
      dry: false,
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
  ] = await Promise.all([
    Promise.resolve()
      .then(() =>
        supabase
          .from('growth_captured_leads')
          .select(
            'id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, converted_user_id, dealer_referral_code, triage_status, whale_score, tool_config'
          )
          .is('parent_table_code', null)
          // in-list: bounded 2 actionable whale triage statuses
          .in('triage_status', ['new', 'vip_starred'])
          .order('whale_score', { ascending: false })
          .limit(60)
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
            'vertical, step_completed, parent_table_code, converted_user_id, utm_source, source_ref_code, dealer_referral_code, tool_config'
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
  const roiLeaderboard = buildClosedLoopRoiLeaderboard(
    !roiRowsRes?.error && Array.isArray(roiRowsRes?.data) ? roiRowsRes.data : []
  ).slice(0, 10);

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
  };

  if (dry) {
    return {
      ok: true,
      dry: true,
      playbookSent: false,
      topWhalesCount: topWhales.length,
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
      title: `Morning Lead Playbook: ${topWhales.length} Priority Organizers`,
      body: `24h Captures: ${pipelineHealth.capturedLast24h} | Harvested: ${pipelineHealth.socialHarvestedLast24h} | Drafts Ready: ${socialDrafts.length} | Charity Renewals: ${charityRenewals.length}.`,
      url: playbookCrmPath,
      tag: `growth-morning-playbook-${todayIso}`,
      data: {
        source: 'growth-morning-playbook',
        topWhalesCount: topWhales.length,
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
      '<div style="background:#081121;border:1px solid #1e3a5f;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#cbd5e1;">',
      `<strong>24h Pipeline Watchdog:</strong> ${pipelineHealth.capturedLast24h} Captures | ${pipelineHealth.receiptsDeliveredLast24h} Receipts Sent | ${pipelineHealth.socialHarvestedLast24h} Public Threads Harvested | ${pipelineHealth.dmFailuresLast24h} DM Failures | ${pipelineHealth.creatorPartnersTotal} Creator Partners | ${pipelineHealth.suppressionsTotal} Suppressions`,
      '</div>',
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Top-10 Uncontacted Whale Organizers</h2>${whalesHtml}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Governance-Safe Public Outreach Drafts</h2>${draftsHtml}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">60-Day Charity Pre-Season Renewal Queue</h2>${renewalsHtml}`,
      `<h2 style="font-size:15px;color:#38bdf8;margin:16px 0 8px;">Closed-Loop Source To Account ROI Leaderboard</h2>${roiHtml}`,
      `<p style="margin:18px 0;"><a href="${escapeHtml(crmUrl)}" style="display:inline-block;padding:10px 18px;background:#1d4ed8;color:#f8fafc;font-weight:700;font-size:14px;text-decoration:none;">Open Growth Leads CRM</a></p>`,
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `Daily Morning Growth Outreach Playbook. <a href="${escapeHtml(crmUrl)}" style="color:#38bdf8;">Manage In Growth Leads CRM</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
      '</p>',
      '</div>',
    ].join('');

    const text = [
      `SMARTER.POKER MORNING LEAD PLAYBOOK (${todayIso})`,
      `24h Watchdog: ${pipelineHealth.capturedLast24h} Captures | ${pipelineHealth.receiptsDeliveredLast24h} Receipts | ${pipelineHealth.socialHarvestedLast24h} Harvested | ${pipelineHealth.dmFailuresLast24h} DM Failures`,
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
      `Anniversary Renewal Queue: ${anniversaryCrmUrl}`,
      `Manage In Growth Leads CRM: ${crmUrl}`,
      FOOTER_POSTAL_LINE,
    ].join('\n');

    const mailRes = await sendTransactionalEmail({
      to: ownerContact.email,
      subject,
      html,
      text,
      idempotencyKey: `growth-morning-playbook-${todayIso}`,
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

  return {
    ok: true,
    dry: false,
    playbookSent: Boolean(emailSent || notifyRes?.ok),
    emailSent,
    bellOk: Boolean(notifyRes?.ok),
    topWhalesCount: topWhales.length,
    socialDraftsCount: socialDrafts.length,
    urgentTonightCount,
    charityRenewalsCount: charityRenewals.length,
    roiLeaderboard,
    pipelineHealth,
  };
}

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
  if (!cleanEmail) return { emailSent: false };

  if (await isContactSuppressed(supabase, cleanEmail, host.phone_e164)) {
    return { emailSent: false, suppressed: true };
  }

  const code = String(host.table_code || '').trim().toUpperCase();
  if (!code) return { emailSent: false };

  const projected = projectCapturedLeadRow(host);
  const cfg = VERTICAL_CONFIG[projected.vertical] || VERTICAL_CONFIG.home_games;
  const resolvedKey =
    (typeof host.contact_key === 'string' && host.contact_key.trim()) || `email:${cleanEmail}`;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);

  let clockRow = null;
  try {
    const { data: cData, error: cErr } = await supabase
      .from('growth_live_clocks')
      .select('event_title, podium_winners, total_entrants')
      .eq('table_code', code)
      .maybeSingle();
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

  const html = [
    '<div style="background:#060d1a;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #1d4ed8;">',
    '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">HOST POST-GAME RECAP</div>',
    `<h1 style="font-size:21px;margin:12px 0 8px;color:#f8fafc;">${escapeHtml(eventTitle)} (${escapeHtml(code)})</h1>`,
    `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(hostName)}, share last night's podium card with your group chat, check updated season standings, or schedule your next game with the same opted-in roster in one click.</p>`,
    '<div style="background:#081121;border:1px solid #1e3a5f;padding:16px;margin-bottom:18px;">',
    `<p style="margin:0 0 12px;font-size:14px;"><strong>1. Schedule Next Game With This Roster:</strong><br><a href="${escapeHtml(rebookUrl)}" style="color:#34d399;font-weight:700;">${escapeHtml(rebookUrl)}</a></p>`,
    `<p style="margin:0 0 12px;font-size:14px;"><strong>2. Season Points Leaderboard:</strong><br><a href="${escapeHtml(leagueUrl)}" style="color:#38bdf8;">${escapeHtml(leagueUrl)}</a></p>`,
    `<p style="margin:0;font-size:14px;"><strong>3. Shareable Podium Brag Card:</strong><br><a href="${escapeHtml(podiumCardUrl)}" style="color:#38bdf8;">${escapeHtml(podiumCardUrl)}</a></p>`,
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
    `- Schedule Next Game With This Roster: ${rebookUrl}`,
    `- Season Points Leaderboard: ${leagueUrl}`,
    `- Shareable Podium Brag Card: ${podiumCardUrl}`,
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

  return { emailSent: Boolean(mailRes?.ok) };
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

  const d2UpperIso = new Date(refDate.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const d2LowerIso = new Date(refDate.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const d7UpperIso = d2LowerIso;
  const d7LowerIso = new Date(refDate.getTime() - 21 * 24 * 60 * 60 * 1000).toISOString();

  const [
    { data: rollcallRows, error: rollErr },
    { data: recapRows, error: recapErr },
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
    if (!sent.emailSent && !sent.suppressed) {
      const { data: rbData, error: rbErr } = await supabase
        .from('growth_captured_leads')
        .update({ recap_sent_at: null, updated_at: nowIso })
        .eq('id', host.id)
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
    nurtureD2Candidates: eligibleNurtureD2.length,
    nurtureD2EmailsSent,
    nurtureD7Candidates: eligibleNurtureD7.length,
    nurtureD7EmailsSent,
    guestRecapCandidates: eligibleGuestRecaps.length,
    guestRecapEmailsSent,
  };
}
