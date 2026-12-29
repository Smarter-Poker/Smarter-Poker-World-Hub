/**
 * Growth Event Lifecycle Engine & Guest Pocket-Clock VAPID Web Push Broadcaster
 * ============================================================================
 * Pure server-only helper (zero extra Next.js API routes) powering:
 *  1. 24-Hour Roll-Call Reminders (`rollcall_reminded_at`) with 1-tap
 *     `/table-scan/<code>?rsvp=confirmed|declined` seat confirmation links.
 *  2. Next-Morning Host Recap & 1-Click Re-Book (`recap_sent_at`) linking
 *     the host's Podium Brag Card, Season Leaderboard (`/league/<code>`), and
 *     1-click "Schedule Next Game With This Roster" (`/start/...?rebook=<code>`).
 *  3. Guest Pocket-Clock VAPID Web Push fan-out (`broadcastTableWebPush`) with
 *     automatic `404`/`410` dead-endpoint deactivation.
 */

import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { POSTAL_ADDRESS as CANONICAL_POSTAL_ADDRESS } from '../email/postalAddress.mjs';
import { inSendHours } from '../promoCampaigns/sendRules.mjs';
import { guardSmsSend } from '../smsSendGuard.mjs';
import { isPushConfigured, sendWebPush } from '../push/web-push.js';
import { VERTICAL_CONFIG, buildPoweredByOrganizerUrl } from './pokerLeadEngine.mjs';
import { issueGrowthUnsubscribeToken } from './pokerLeadTokens.server.mjs';

const SITE_ORIGIN = 'https://smarter.poker';
const FOOTER_POSTAL_LINE = `Smarter.Poker, ${CANONICAL_POSTAL_ADDRESS}`;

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

export function buildGrowthUnsubscribeUrl(contactKey) {
  const token = issueGrowthUnsubscribeToken(contactKey);
  const urlObj = new URL('/api/growth/unsubscribe', SITE_ORIGIN);
  if (token) urlObj.searchParams.set('t', token);
  return urlObj.href;
}

async function isContactSuppressed(supabase, email, phoneE164) {
  if (!supabase || typeof supabase.from !== 'function') return false;
  const values = [
    email ? String(email).trim().toLowerCase() : null,
    phoneE164 ? String(phoneE164).trim() : null,
  ].filter(Boolean);
  if (values.length === 0) return false;
  try {
    const { data, error } = await supabase
      .from('growth_suppressions')
      .select('id')
      // in-list: bounded max 2 contact values (email + E.164 phone)
      .in('normalized_value', values.slice(0, 2))
      .limit(1);
    if (error) return false;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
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
  const confirmUrl = buildPublicUrl(`/table-scan/${encodeURIComponent(targetCode)}?rsvp=confirmed`);
  const declineUrl = buildPublicUrl(`/table-scan/${encodeURIComponent(targetCode)}?rsvp=declined`);
  const eventTitle = String(row.organization_name || 'Upcoming Poker Game').trim().slice(0, 120);
  const playerName = row.display_name && String(row.display_name).trim()
    ? String(row.display_name).trim().slice(0, 80)
    : 'Player';

  let emailSent = false;
  let smsSent = false;

  if (cleanEmail) {
    const subject = `24-Hour Seat Roll-Call: ${eventTitle} (${targetCode}) - Smarter.Poker`;
    const html = [
      '<div style="background:#060d1a;color:#f2f7ff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #2b4663;">',
      '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">24-HOUR SEAT ROLL-CALL</div>',
      `<h1 style="font-size:21px;margin:12px 0 8px;color:#ffffff;">${escapeHtml(eventTitle)} (${escapeHtml(targetCode)})</h1>`,
      `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(playerName)}, your confirmed seat for ${escapeHtml(String(row.event_date || 'tomorrow'))} is coming up. Confirm in one tap below, or release your seat so the next waitlisted player can step in.</p>`,
      '<div style="margin:0 0 20px;">',
      `<a href="${escapeHtml(confirmUrl)}" style="display:inline-block;padding:11px 18px;margin:0 10px 10px 0;background:#10b981;color:#04131d;font-weight:800;font-size:14px;text-decoration:none;">Confirm My Seat</a>`,
      `<a href="${escapeHtml(declineUrl)}" style="display:inline-block;padding:11px 18px;margin:0 0 10px 0;background:#132642;border:1px solid #475569;color:#f2f7ff;font-weight:700;font-size:14px;text-decoration:none;">Release Seat To Waitlist</a>`,
      '</div>',
      '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
      `You are receiving this seat roll-call because you registered for table ${escapeHtml(targetCode)} on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#86daff;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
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
  const twilioFrom = String(process.env.TWILIO_PHONE_NUMBER || '').trim();

  if (cleanPhone && row.sms_opt_in === true && twilioSid && twilioToken && twilioFrom && typeof fetchImpl === 'function') {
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

  const cfg = VERTICAL_CONFIG[host.vertical] || VERTICAL_CONFIG.home_games;
  const resolvedKey =
    (typeof host.contact_key === 'string' && host.contact_key.trim()) || `email:${cleanEmail}`;
  const unsubscribeUrl = buildGrowthUnsubscribeUrl(resolvedKey);

  const podiumCardUrl = buildPublicUrl(`/api/og/podium-card?code=${encodeURIComponent(code)}`);
  const leagueUrl = buildPublicUrl(`/league/${encodeURIComponent(code)}`);
  const rebookUrl = buildPublicUrl(`${cfg.startPath}?rebook=${encodeURIComponent(code)}`);
  const poweredUrl = buildPoweredByOrganizerUrl({ surface: 'recap_email', vertical: host.vertical, code });

  const hostName = host.display_name && String(host.display_name).trim()
    ? String(host.display_name).trim().slice(0, 80)
    : 'Host';
  const eventTitle = String(host.organization_name || 'Your Poker Night').trim().slice(0, 120);
  const subject = `Game Night Recap & 1-Click Next Roster (${code}) - Smarter.Poker`;

  const html = [
    '<div style="background:#060d1a;color:#f2f7ff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:28px 24px;max-width:600px;margin:0 auto;border:1px solid #2b4663;">',
    '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">HOST POST-GAME RECAP</div>',
    `<h1 style="font-size:21px;margin:12px 0 8px;color:#ffffff;">${escapeHtml(eventTitle)} (${escapeHtml(code)})</h1>`,
    `<p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 18px;">Hi ${escapeHtml(hostName)}, share last night's podium card with your group chat, check updated season standings, or schedule your next game with the same opted-in roster in one click.</p>`,
    '<div style="background:#0b1629;border:1px solid #2b4663;padding:16px;margin-bottom:18px;">',
    `<p style="margin:0 0 12px;font-size:14px;"><strong>1. Schedule Next Game With This Roster:</strong><br><a href="${escapeHtml(rebookUrl)}" style="color:#34d399;font-weight:700;">${escapeHtml(rebookUrl)}</a></p>`,
    `<p style="margin:0 0 12px;font-size:14px;"><strong>2. Season Points Leaderboard:</strong><br><a href="${escapeHtml(leagueUrl)}" style="color:#38bdf8;">${escapeHtml(leagueUrl)}</a></p>`,
    `<p style="margin:0;font-size:14px;"><strong>3. Shareable Podium Brag Card:</strong><br><a href="${escapeHtml(podiumCardUrl)}" style="color:#38bdf8;">${escapeHtml(podiumCardUrl)}</a></p>`,
    '</div>',
    `<p style="font-size:13px;color:#94a3b8;margin:0 0 14px;">Know another host or bar organizer? <a href="${escapeHtml(poweredUrl)}" style="color:#38bdf8;">Share Free Smarter.Poker Host Tools</a></p>`,
    '<p style="font-size:12px;line-height:1.5;color:#94a3b8;border-top:1px solid #1e293b;padding-top:14px;margin:18px 0 0;">',
    `You are receiving this host recap because you created table ${escapeHtml(code)} on Smarter.Poker. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#86daff;">One-Click Unsubscribe</a><br>${escapeHtml(FOOTER_POSTAL_LINE)}`,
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
    };
  }
  const utcMidnight = Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate());
  const todayIso = new Date(utcMidnight).toISOString().slice(0, 10);
  const tomorrowIso = new Date(utcMidnight + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const dayAfterIso = new Date(utcMidnight + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const yesterdayIso = new Date(utcMidnight - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const nowIso = refDate.toISOString();

  const [
    { data: rollcallRows, error: rollErr },
    { data: recapRows, error: recapErr },
  ] = await Promise.all([
    supabase
      .from('growth_captured_leads')
      .select(
        'id, table_code, parent_table_code, vertical, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, event_date, seat_status, rollcall_reminded_at'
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
        'id, table_code, parent_table_code, vertical, email, phone_e164, sms_opt_in, contact_key, display_name, organization_name, event_date, recap_sent_at'
      )
      .is('parent_table_code', null)
      .eq('event_date', yesterdayIso)
      .is('recap_sent_at', null)
      .order('created_at', { ascending: true })
      .limit(50),
  ]);

  if (rollErr || recapErr) {
    return {
      ok: false,
      error: (rollErr || recapErr)?.message || 'Lifecycle Query Failed',
    };
  }

  // Filter roll-call rows strictly to [todayIso, tomorrowIso] (within next ~24-36h across timezones)
  const eligibleRollcalls = (Array.isArray(rollcallRows) ? rollcallRows : []).filter(
    (r) => r?.event_date && r.event_date >= todayIso && r.event_date <= tomorrowIso
  );
  const eligibleRecaps = Array.isArray(recapRows) ? recapRows : [];

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      rollcallCandidates: eligibleRollcalls.length,
      recapCandidates: eligibleRecaps.length,
      rollcallEmailsSent: 0,
      rollcallSmsSent: 0,
      recapEmailsSent: 0,
    };
  }

  let rollcallClaimed = 0;
  let rollcallEmailsSent = 0;
  let rollcallSmsSent = 0;

  for (const row of eligibleRollcalls) {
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
  }

  let recapClaimed = 0;
  let recapEmailsSent = 0;

  for (const host of eligibleRecaps) {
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
  }

  return {
    ok: true,
    dryRun: false,
    rollcallCandidates: eligibleRollcalls.length,
    rollcallClaimed,
    rollcallEmailsSent,
    rollcallSmsSent,
    recapCandidates: eligibleRecaps.length,
    recapClaimed,
    recapEmailsSent,
  };
}
