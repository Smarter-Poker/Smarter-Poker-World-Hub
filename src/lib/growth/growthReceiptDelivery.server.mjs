/**
 * Growth Lead Capture Transactional Receipt & Opt-In SMS Delivery
 * ============================================================================
 * Delivers saved tournament clock, printable QR table-tent, mobile check-in,
 * and optional public charity RSVP links when an organizer or player saves a
 * setup on `/start/*`.
 *
 * Safeguards:
 *  - Every email uses `sendTransactionalEmail` with a deterministic
 *    `Idempotency-Key` (`growth-receipt-<leadId>-s<step>`), RFC 8058 1-click
 *    `List-Unsubscribe` + `List-Unsubscribe-Post` headers, and a signed
 *    1-click unsubscribe footer link.
 *  - Every SMS requires `smsOptIn === true`, checks `growth_suppressions`, and
 *    passes `guardSmsSend` (`purpose: 'growth-receipt'`) before calling Twilio.
 *  - Never throws; stamps `receipt_sent_at` on `growth_captured_leads` when
 *    either channel delivers.
 */

import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { POSTAL_ADDRESS as CANONICAL_POSTAL_ADDRESS } from '../email/postalAddress.mjs';
import { OWNER_USER_ID } from '../acquisition/ownerNewUserAlert.mjs';
import { guardSmsSend } from '../smsSendGuard.mjs';
import { durableCallerKey } from '../apiRateLimit.js';
import { VERTICAL_CONFIG, isSyntheticGrowthRecord } from './pokerLeadEngine.mjs';
import { issueGrowthUnsubscribeToken } from './pokerLeadTokens.server.mjs';

const SITE_ORIGIN = 'https://smarter.poker';
const POSTAL_ADDRESS = `Smarter.Poker, ${CANONICAL_POSTAL_ADDRESS}`;
const RECEIPT_COOLDOWN_MS = 5 * 60 * 1000;

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPublicUrl(pathname) {
  return new URL(pathname, SITE_ORIGIN).href;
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
    /* fail-soft suppression check */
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
      /* fail-soft when sms_delivery_receipts is absent in unit mocks */
    }
  }

  return false;
}

export async function sendGrowthCaptureReceipt(
  supabase,
  {
    req = null,
    leadId,
    step = 1,
    vertical = 'home_games',
    email = null,
    phoneE164 = null,
    smsOptIn = false,
    contactKey = null,
    tableCode,
    charitySlug = null,
    displayName = null,
    existingLead = null,
    notifyOwnerClaim = false,
    claimedListingTitle = null,
    nowMs = Date.now(),
    fetchImpl = globalThis.fetch,
  } = {}
) {
  try {
    const cleanCode = String(tableCode || '').trim().toUpperCase();
    const cleanLeadId = String(leadId || '').trim();
    if (!cleanCode || !cleanLeadId) {
      return { ok: false, emailSent: false, smsSent: false, reason: 'missing_lead_or_code' };
    }

    const cleanEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
    const cleanPhone = typeof phoneE164 === 'string' && phoneE164.trim() ? phoneE164.trim() : null;
    if (!cleanEmail && !cleanPhone) {
      return { ok: false, emailSent: false, smsSent: false, reason: 'no_contact' };
    }

    const cleanCharitySlug = typeof charitySlug === 'string' && charitySlug.trim() ? charitySlug.trim() : null;
    const bypassStep2CharityCooldown = Number(step) === 2 && Boolean(cleanCharitySlug);

    if (!bypassStep2CharityCooldown) {
      let priorReceiptAt = existingLead?.receipt_sent_at || null;
      if (!priorReceiptAt && supabase && typeof supabase.from === 'function') {
        try {
          const { data: leadRows, error: leadReadErr } = await supabase
            .from('growth_captured_leads')
            .select('id, receipt_sent_at')
            .eq('id', cleanLeadId)
            .limit(1);
          const leadRow = Array.isArray(leadRows) ? leadRows[0] : leadRows;
          if (!leadReadErr && leadRow?.receipt_sent_at) {
            priorReceiptAt = leadRow.receipt_sent_at;
          }
        } catch {
          /* non-blocking cooldown check */
        }
      }

      if (priorReceiptAt) {
        const sentMs = Date.parse(String(priorReceiptAt));
        if (Number.isFinite(sentMs) && nowMs - sentMs >= 0 && nowMs - sentMs < RECEIPT_COOLDOWN_MS) {
          return {
            ok: false,
            emailSent: false,
            smsSent: false,
            sentEmail: false,
            sentSms: false,
            reason: 'cooldown_active',
            skippedReason: 'cooldown_active',
          };
        }
      }
    }

    if (await isContactSuppressed(supabase, cleanEmail, cleanPhone)) {
      return { ok: false, emailSent: false, smsSent: false, reason: 'suppressed' };
    }

    const fallbackKey = cleanEmail ? `email:${cleanEmail}` : `phone:${cleanPhone}`;
    const resolvedKey =
      (typeof contactKey === 'string' && contactKey.trim()) || fallbackKey;
    const unsubToken =
      issueGrowthUnsubscribeToken(resolvedKey) || issueGrowthUnsubscribeToken(fallbackKey);
    const unsubUrlObj = new URL('/api/growth/unsubscribe', SITE_ORIGIN);
    if (unsubToken) unsubUrlObj.searchParams.set('t', unsubToken);
    const unsubscribeUrl = unsubUrlObj.href;

    const cfg = VERTICAL_CONFIG[vertical] || VERTICAL_CONFIG.home_games;
    const tvClockUrl = buildPublicUrl(`/tv/${encodeURIComponent(cleanCode)}`);
    const clockUrl = buildPublicUrl(`${cfg.startPath}?code=${encodeURIComponent(cleanCode)}`);
    const tableTentUrl = buildPublicUrl(`/table-tent/${encodeURIComponent(cleanCode)}`);
    const tableScanUrl = buildPublicUrl(`/table-scan/${encodeURIComponent(cleanCode)}`);
    const eventFlyerUrl = buildPublicUrl(`/api/og/event-flyer?code=${encodeURIComponent(cleanCode)}`);
    const charityUrl = cleanCharitySlug
      ? buildPublicUrl(`/charity/${encodeURIComponent(cleanCharitySlug)}`)
      : null;

    let emailSent = false;
    let smsSent = false;

    if (cleanEmail) {
      const greeting = displayName && String(displayName).trim()
        ? `Hi ${escapeHtml(String(displayName).trim().slice(0, 80))},`
        : 'Hi there,';
      const plainGreeting = displayName && String(displayName).trim()
        ? `Hi ${String(displayName).trim().slice(0, 80)},`
        : 'Hi there,';
      const subject = charityUrl
        ? `Your Saved Charity Poker Event Kit (${cleanCode}) - Smarter.Poker`
        : `Your Saved Poker Table & Live Blind Clock (${cleanCode}) - Smarter.Poker`;

      const html = [
        '<div style="background:#060d1a;color:#f2f7ff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #2b4663;">',
        '<div style="font-size:13px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">SMARTER.POKER HOST SUITE</div>',
        `<h1 style="font-size:22px;margin:12px 0 8px;color:#ffffff;">Table Code: ${escapeHtml(cleanCode)}</h1>`,
        `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">${greeting} your Smarter.Poker game preset and live QR table links are ready to open on any TV, laptop, tablet, or phone.</p>`,
        '<div style="background:#0b1629;border:1px solid #2b4663;padding:16px;margin-bottom:18px;">',
        `<p style="margin:0 0 10px;font-size:14px;"><strong>1. Live 4K TV Blind Clock:</strong><br><a href="${escapeHtml(tvClockUrl)}" style="color:#38bdf8;">${escapeHtml(tvClockUrl)}</a></p>`,
        `<p style="margin:0 0 10px;font-size:14px;"><strong>2. Saved Organizer Setup:</strong><br><a href="${escapeHtml(clockUrl)}" style="color:#38bdf8;">${escapeHtml(clockUrl)}</a></p>`,
        `<p style="margin:0 0 10px;font-size:14px;"><strong>3. Printable QR Table-Tent Card:</strong><br><a href="${escapeHtml(tableTentUrl)}" style="color:#38bdf8;">${escapeHtml(tableTentUrl)}</a></p>`,
        `<p style="margin:0 0 10px;font-size:14px;"><strong>4. Player Mobile Seat Check-In &amp; Pocket Clock:</strong><br><a href="${escapeHtml(tableScanUrl)}" style="color:#5cc8fb;">${escapeHtml(tableScanUrl)}</a></p>`,
        `<p style="margin:0${charityUrl ? ' 0 10px' : ''};font-size:14px;"><strong>5. Downloadable 1080x1920 Story &amp; Promo QR Flyer:</strong><br><a href="${escapeHtml(eventFlyerUrl)}" style="color:#38bdf8;">${escapeHtml(eventFlyerUrl)}</a></p>`,
        charityUrl
          ? `<p style="margin:0;font-size:14px;"><strong>6. Public Charity RSVP &amp; Table-Sponsor Page:</strong><br><a href="${escapeHtml(charityUrl)}" style="color:#5cc8fb;">${escapeHtml(charityUrl)}</a></p>`
          : '',
        '</div>',
        '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
        `You are receiving this saved-link receipt because this address was entered on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#86daff;">One-Click Unsubscribe</a><br>${escapeHtml(POSTAL_ADDRESS)}`,
        '</p>',
        '</div>',
      ].join('');

      const textLines = [
        'SMARTER.POKER HOST SUITE',
        `Table Code: ${cleanCode}`,
        '',
        `${plainGreeting} your Smarter.Poker game preset and live QR table links are ready:`,
        `- Live 4K TV Blind Clock: ${tvClockUrl}`,
        `- Saved Organizer Setup: ${clockUrl}`,
        `- Printable QR Table-Tent: ${tableTentUrl}`,
        `- Mobile Seat Check-In & Pocket Clock: ${tableScanUrl}`,
        `- Downloadable 1080x1920 Story & Promo QR Flyer: ${eventFlyerUrl}`,
      ];
      if (charityUrl) {
        textLines.push(`- Public Charity RSVP & Table-Sponsor Page: ${charityUrl}`);
      }
      textLines.push('', `One-Click Unsubscribe: ${unsubscribeUrl}`, POSTAL_ADDRESS);

      const mailRes = await sendTransactionalEmail({
        to: cleanEmail,
        subject,
        html,
        text: textLines.join('\n'),
        idempotencyKey: `growth-receipt-${cleanLeadId}-s${Number(step) === 2 ? 2 : 1}${cleanCharitySlug ? `-${cleanCharitySlug}` : ''}`,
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

    if (cleanPhone && smsOptIn === true && twilioSid && twilioToken && twilioFrom && typeof fetchImpl === 'function') {
      const callerKey = req ? durableCallerKey(req) : `growth-receipt:${cleanLeadId}`;
      const guard = await guardSmsSend(supabase, {
        phone: cleanPhone,
        purpose: 'growth-receipt',
        callerKey,
      });
      if (guard && guard.ok === true) {
        const primaryLink = charityUrl || tableScanUrl;
        const smsBody = `Smarter.Poker Table ${cleanCode} Saved: ${primaryLink} | Printable QR: ${tableTentUrl} - Reply STOP to opt out`;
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
        smsSent = Boolean(smsResp && smsResp.ok);
      }
    }

    if ((emailSent || smsSent) && supabase && typeof supabase.from === 'function') {
      const nowStampIso = new Date().toISOString();
      const { data: stamped, error: stampErr } = await supabase
        .from('growth_captured_leads')
        .update({
          receipt_sent_at: nowStampIso,
          updated_at: nowStampIso,
        })
        .eq('id', cleanLeadId)
        .select('id')
        .limit(1);
      if (stampErr) {
        void stamped;
      }
    }

    if (notifyOwnerClaim && supabase && typeof supabase.from === 'function') {
      try {
        const isSynth = isSyntheticGrowthRecord({
          email: cleanEmail,
          display_name: displayName,
          event_title: claimedListingTitle,
        });
        if (!isSynth) {
          const claimTitle = String(claimedListingTitle || cleanCharitySlug || cleanCode)
            .replace(/[\u2013\u2014]/g, '-')
            .trim()
            .slice(0, 100);
          const crmPath = `/admin/growth-leads?tab=captured&lead=${encodeURIComponent(cleanLeadId)}`;
          const ownerEmail = String(process.env.OWNER_ALERT_EMAIL || '').trim().toLowerCase();
          if (ownerEmail && ownerEmail !== cleanEmail) {
            await sendTransactionalEmail({
              to: ownerEmail,
              subject: `[Unclaimed Listing Claimed] ${claimTitle} (${cleanCode}) - Smarter.Poker`,
              html: `<div style="background:#060d1a;color:#f8fafc;padding:20px;font-family:sans-serif;border:1px solid #1d4ed8;"><h2 style="margin:0 0 10px;color:#38bdf8;">Unclaimed Directory Listing Claimed</h2><p style="margin:0 0 12px;color:#cbd5e1;">Organizer <strong>${escapeHtml(displayName || cleanEmail || cleanPhone || 'Director')}</strong> claimed <strong>${escapeHtml(claimTitle)}</strong> (${escapeHtml(cleanCode)}).</p><a href="${escapeHtml(buildPublicUrl(crmPath))}" style="color:#38bdf8;font-weight:700;">Open In Growth Leads CRM</a><p style="font-size:12px;color:#94a3b8;margin:16px 0 0;">${escapeHtml(POSTAL_ADDRESS)}</p></div>`,
              text: `Unclaimed Directory Listing Claimed: ${claimTitle} (${cleanCode})\nOrganizer: ${displayName || cleanEmail || cleanPhone || 'Director'}\nCRM: ${buildPublicUrl(crmPath)}\n${POSTAL_ADDRESS}`,
              idempotencyKey: `owner-claim-alert-${cleanCode}-${cleanLeadId}`,
              fetchImpl,
            }).catch(() => null);
          }
          const notifyMod = await import('../notify.js').catch(() => null);
          if (typeof notifyMod?.notify === 'function') {
            await notifyMod
              .notify(supabase, {
                userId: OWNER_USER_ID,
                type: 'system',
                title: `Unclaimed Listing Claimed: ${claimTitle}`,
                body: `Organizer ${String(displayName || cleanEmail || cleanPhone || 'Director').slice(0, 80)} claimed ${cleanCode} (${vertical}).`,
                url: crmPath,
                tag: `growth-listing-claim-${cleanCode}`,
                data: {
                  kind: 'growth_unclaimed_listing_claimed',
                  leadId: cleanLeadId,
                  tableCode: cleanCode,
                  charitySlug: cleanCharitySlug,
                  vertical,
                },
              })
              .catch(() => null);
          }
        }
      } catch {
        /* non-blocking owner claim notification */
      }
    }

    return {
      ok: emailSent || smsSent,
      emailSent,
      smsSent,
      eventFlyerUrl,
      unsubscribeUrl,
    };
  } catch {
    return { ok: false, emailSent: false, smsSent: false };
  }
}
