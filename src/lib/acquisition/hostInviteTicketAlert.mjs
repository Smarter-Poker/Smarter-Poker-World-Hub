/**
 * Host Ticket Alert, Anti-Burner Duplicate Risk Assessment & Live Next Tournament
 * helper for club-invited signups (e.g. https://smarter.poker/i/ZG9YGMZ).
 *
 * Strictly server-only. Uses existing Twilio (`sendSms`, `ownerPhone`), Resend
 * (`sendTransactionalEmail`), and in-app notification (`notify`) infrastructure
 * with idempotent database receipts in `public.club_invite_ticket_queue`.
 */
import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { sendSms, ownerPhone } from '../dailyDigest/delivery.mjs';
import {
  assessInviteDuplicateRisk,
  canonicalizeEmailForDuplicateCheck,
  hashCanonicalEmail,
} from './inviteDuplicateRisk.mjs';
export {
  assessInviteDuplicateRisk,
  canonicalizeEmailForDuplicateCheck,
  hashCanonicalEmail,
};

export const KINGS_CLUB_UUID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
export const MIDWAY_UNION_UUID = 'fade0000-0000-0000-0000-000000000001';
export const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
const DEFAULT_ALERT_EMAIL = 'support@smarter.poker';

/**
 * Query the club's (or its union's) actual next scheduled guaranteed tournament
 * from `public.tournaments` so /auth/signup can show a live, truthful countdown.
 * Fails open to `null` (never blocks signup rendering).
 */
export async function loadNextClubTournament(db, clubId = KINGS_CLUB_UUID) {
  if (!db || typeof db.from !== 'function' || !clubId) return null;
  try {
    const clubIds = [String(clubId)];
    const unionIds = [];
    const { data: unionRows } = await db
      .from('union_clubs')
      .select('union_id')
      .eq('club_id', clubId)
      .limit(5);
    if (Array.isArray(unionRows)) {
      for (const row of unionRows) {
        if (row?.union_id) unionIds.push(String(row.union_id));
      }
    }
    if (String(clubId) === KINGS_CLUB_UUID && !unionIds.includes(MIDWAY_UNION_UUID)) {
      unionIds.push(MIDWAY_UNION_UUID);
    }
    const filters = [`club_id.in.(${clubIds.join(',')})`];
    if (unionIds.length > 0) {
      filters.push(`union_id.in.(${unionIds.join(',')})`);
    }
    const nowIso = new Date().toISOString();
    const { data: rows, error } = await db
      .from('tournaments')
      .select('id, name, start_time, status, buy_in_amount, guaranteed_prize')
      .or(filters.join(','))
      .in('status', ['ANNOUNCED', 'REGISTERING', 'LATE_REG'])
      .gt('start_time', nowIso)
      .gt('guaranteed_prize', 0)
      .order('start_time', { ascending: true })
      .limit(1);
    if (error || !Array.isArray(rows) || !rows.length) return null;
    const t = rows[0];
    if (!t?.name || !t?.start_time) return null;
    return {
      id: String(t.id),
      name: String(t.name).trim(),
      startTime: String(t.start_time),
      guaranteedPrize: Number(t.guaranteed_prize || 0),
      buyInAmount: Number(t.buy_in_amount || 0),
    };
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanShort(value, max = 80) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

/**
 * Record a club-invited signup in `public.club_invite_ticket_queue`, compute
 * anti-burner duplicate risk, emit a `signup_completed` row in
 * `public.club_invite_funnel_events`, and send an idempotent Host Ticket Alert
 * (in-app notification + Resend email + Twilio SMS for owner-hosted invites).
 */
export async function recordAndNotifyHostClubInviteSignup(
  db,
  {
    userId,
    email = '',
    firstName = '',
    lastName = '',
    username = '',
    inviteCode = '',
    clubId = KINGS_CLUB_UUID,
    clubName = 'Kings Club',
    clubNumber = '25450',
    inviterId = OWNER_USER_ID,
    authMethod = 'unknown',
    utm = null,
    deviceId = '',
    phoneVerified = false,
    clubJoined = null,
    sendEmail = sendTransactionalEmail,
    sendSmsFn = sendSms,
    notifyFn = null,
  } = {}
) {
  const cleanCode = cleanShort(String(inviteCode || '').toUpperCase(), 24);
  if (!db || !userId || !cleanCode) return { queued: false, alerted: false, reason: 'missing_args' };

  const emailHash = hashCanonicalEmail(email);
  let priorCanonicalEmailCount = 0;
  let priorDeviceCount = 0;
  let abuseLogCount = 0;

  try {
    if (emailHash) {
      const { count } = await db
        .from('club_invite_ticket_queue')
        .select('id', { count: 'exact', head: true })
        .eq('email_sha256', emailHash)
        .neq('user_id', userId);
      priorCanonicalEmailCount = Number(count || 0);
    }
  } catch { /* best-effort duplicate check */ }

  try {
    if (deviceId) {
      const { count } = await db
        .from('club_invite_attributions')
        .select('id', { count: 'exact', head: true })
        .eq('device_id', deviceId)
        .neq('user_id', userId);
      priorDeviceCount = Number(count || 0);
    }
  } catch { /* best-effort device check */ }

  try {
    const { count } = await db
      .from('signup_abuse_log')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    abuseLogCount = Number(count || 0);
  } catch { /* best-effort abuse check */ }

  const { riskLevel, riskFlags } = assessInviteDuplicateRisk({
    email,
    priorCanonicalEmailCount,
    priorDeviceCount,
    abuseLogCount,
    phoneVerified,
  });

  const displayName = [cleanShort(firstName, 40), cleanShort(lastName, 40)].filter(Boolean).join(' ') || null;
  const cleanUsername = cleanShort(username, 40) || null;
  const resolvedClubId = cleanShort(clubId, 64) || KINGS_CLUB_UUID;
  const resolvedInviterId = cleanShort(inviterId, 64) || OWNER_USER_ID;

  // Check if already queued & alerted (idempotency guard)
  let existingRow = null;
  try {
    const { data } = await db
      .from('club_invite_ticket_queue')
      .select('id, host_alert_sent_at, ticket_status')
      .eq('user_id', userId)
      .eq('invite_code', cleanCode)
      .maybeSingle();
    existingRow = data || null;
  } catch { /* ignore lookup failure */ }

  let isClubJoined = clubJoined === true;
  if (clubJoined === null) {
    try {
      const { data: memberRow } = await db
        .from('club_members')
        .select('user_id')
        .eq('club_id', resolvedClubId)
        .eq('user_id', userId)
        .maybeSingle();
      if (memberRow?.user_id) isClubJoined = true;
    } catch { /* non-blocking membership check */ }
  }

  const nowIso = new Date().toISOString();
  const rowPayload = {
    user_id: userId,
    club_id: resolvedClubId,
    invite_code: cleanCode,
    inviter_id: resolvedInviterId,
    ...(cleanUsername ? { username: cleanUsername } : {}),
    ...(displayName ? { display_name: displayName } : {}),
    ...(emailHash ? { email_sha256: emailHash } : {}),
    ...(isClubJoined ? { club_joined: true } : {}),
    phone_verified: Boolean(phoneVerified),
    auth_method: cleanShort(authMethod, 32) || null,
    utm_source: cleanShort(utm?.utmSource || utm?.utm_source, 64) || null,
    utm_medium: cleanShort(utm?.utmMedium || utm?.utm_medium, 64) || null,
    utm_campaign: cleanShort(utm?.utmCampaign || utm?.utm_campaign, 120) || null,
    utm_content: cleanShort(utm?.utmContent || utm?.utm_content, 120) || null,
    risk_level: riskLevel,
    risk_flags: riskFlags,
    updated_at: nowIso,
  };

  let queued = true;
  try {
    const upsertRes = await db
      .from('club_invite_ticket_queue')
      .upsert(rowPayload, { onConflict: 'user_id,invite_code' });
    if (upsertRes?.error) {
      queued = false;
    }
  } catch {
    queued = false;
    /* never fail signup if ticket queue write fails */
  }

  if (!existingRow) {
    try {
      await db.from('club_invite_funnel_events').insert({
        invite_code: cleanCode,
        step: 'signup_completed',
        provider: cleanShort(authMethod, 32) || null,
        utm_source: rowPayload.utm_source,
        utm_medium: rowPayload.utm_medium,
        utm_campaign: rowPayload.utm_campaign,
        utm_content: rowPayload.utm_content,
      });
    } catch { /* non-blocking funnel telemetry */ }
  }

  if (existingRow?.host_alert_sent_at) {
    return { queued, alerted: false, duplicate: true, riskLevel, riskFlags };
  }

  // Atomically claim alert ownership before dispatching across channels so
  // concurrent signup-details + complete-registration calls cannot double-notify.
  // Only run the claim UPDATE when the queue row was actually persisted; if the
  // upsert failed, a 0-row UPDATE is NOT a duplicate and must not drop alerts.
  const claimIso = new Date().toISOString();
  let claimedAtomically = false;
  if (queued) {
    try {
      let claimQ = db
        .from('club_invite_ticket_queue')
        .update({ host_alert_sent_at: claimIso, updated_at: claimIso })
        .eq('user_id', userId)
        .eq('invite_code', cleanCode);
      if (typeof claimQ?.is === 'function') {
        claimQ = claimQ.is('host_alert_sent_at', null);
        if (typeof claimQ?.select === 'function') {
          const claimRes = await claimQ.select('id');
          if (!claimRes?.error && Array.isArray(claimRes?.data)) {
            if (claimRes.data.length === 0) {
              return { queued, alerted: false, duplicate: true, riskLevel, riskFlags };
            }
            claimedAtomically = true;
          }
        }
      }
    } catch { /* fallback to post-send stamp for simplified test mocks */ }
  }

  const isOwnerInviter = resolvedInviterId === OWNER_USER_ID;
  const label = cleanUsername || displayName || 'New Player';
  const clubLabel = cleanShort(clubName, 60) || 'Kings Club';
  const riskBadge = riskLevel === 'high' ? 'HIGH RISK' : riskLevel === 'medium' ? 'REVIEW' : 'CLEAN';
  const queuePath = isOwnerInviter
    ? '/admin/signup-health#kings-club-tickets'
    : `/hub/club-arena/clubs/${encodeURIComponent(resolvedClubId)}`;
  const queueUrl = `https://smarter.poker${queuePath}`;

  let alerted = false;

  // 1. In-app / Push notification to host
  try {
    const deliver = notifyFn || (await import('../notify.js')).notify;
    if (typeof deliver === 'function') {
      const notifyRes = await deliver(db, {
        userId: resolvedInviterId,
        type: 'club_invite_joined',
        title: `New ${clubLabel} Ticket Signup: ${label}`,
        body: isOwnerInviter
          ? `Username: ${label} · Code: ${cleanCode} · Risk: ${riskBadge}. Open Ticket Queue to send their tournament ticket.`
          : `Username: ${label} · Code: ${cleanCode} · Risk: ${riskBadge}. Open your club dashboard to view the new member.`,
        url: queuePath,
        tag: `host-ticket-alert:${userId}:${cleanCode}`,
        data: {
          userId,
          username: cleanUsername,
          inviteCode: cleanCode,
          clubId: resolvedClubId,
          riskLevel,
          riskFlags,
        },
      });
      if (notifyRes === undefined || notifyRes?.ok === true || notifyRes?.push?.sent === true) {
        alerted = true;
      }
    }
  } catch { /* non-blocking */ }

  // 2. Resend transactional email alert to owner (only when owner is the inviter)
  const alertEmail = isOwnerInviter
    ? (cleanShort(process.env.OWNER_SIGNUP_ALERT_EMAIL, 120) || DEFAULT_ALERT_EMAIL)
    : '';
  try {
    if (typeof sendEmail === 'function' && alertEmail) {
      const subject = `[${clubLabel} Ticket] New Signup: ${label} (${cleanCode} · ${riskBadge})`;
      const text = [
        `New ${clubLabel} Invite Signup Ready For Tournament Ticket`,
        `Username: ${label}`,
        displayName ? `Name: ${displayName}` : null,
        `Invite Code: ${cleanCode} (Club #${clubNumber || '25450'})`,
        `Auth Method: ${authMethod || 'unknown'}`,
        `Phone Verified: ${phoneVerified ? 'Yes' : 'Pending'}`,
        `Duplicate Risk: ${riskBadge}${riskFlags.length ? ` (${riskFlags.join(', ')})` : ''}`,
        rowPayload.utm_campaign ? `Campaign: ${rowPayload.utm_campaign}${rowPayload.utm_content ? ` / ${rowPayload.utm_content}` : ''}` : null,
        `Ticket Queue: ${queueUrl}`,
      ].filter(Boolean).join('\n');
      const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#0a1220;color:#eef6ff;border:1px solid #2b4663;">
        <p style="margin:0 0 8px;color:#38bdf8;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;">Smarter.Poker · ${escapeHtml(clubLabel)} Ticket Alert</p>
        <h2 style="margin:0 0 14px;color:#ffffff;font-size:22px;">New Invited Player: ${escapeHtml(label)}</h2>
        <p style="margin:0 0 10px;font-size:15px;"><strong>Username:</strong> ${escapeHtml(label)}${displayName ? `<br/><strong>Name:</strong> ${escapeHtml(displayName)}` : ''}<br/><strong>Invite Code:</strong> ${escapeHtml(cleanCode)} (Club #${escapeHtml(clubNumber || '25450')})<br/><strong>Method:</strong> ${escapeHtml(authMethod || 'unknown')}<br/><strong>Phone Verified:</strong> ${phoneVerified ? 'Yes' : 'Not Yet'}<br/><strong>Risk:</strong> ${escapeHtml(riskBadge)}${riskFlags.length ? ` (${escapeHtml(riskFlags.join(', '))})` : ''}</p>
        <p style="margin:18px 0 0;"><a href="${escapeHtml(queueUrl)}" style="display:inline-block;padding:12px 20px;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;">Open Ticket Queue</a></p>
      </div>`;
      const res = await sendEmail({
        to: alertEmail,
        subject,
        html,
        text,
        idempotencyKey: `host-ticket-alert:${userId}:${cleanCode}`,
      });
      if (res?.ok === true) alerted = true;
    }
  } catch { /* non-blocking */ }

  // 3. Twilio SMS alert directly to Dan's owner phone when owner is the inviter
  try {
    const destPhone = isOwnerInviter && typeof ownerPhone === 'function' ? ownerPhone() : '';
    if (destPhone && typeof sendSmsFn === 'function') {
      const smsBody = `${clubLabel} Ticket Alert (${cleanCode}): ${label}${displayName ? ` (${displayName})` : ''} just signed up [${riskBadge}]. Queue: ${queueUrl}`;
      const smsRes = await sendSmsFn(smsBody, { to: destPhone, sb: db });
      if (smsRes?.ok) alerted = true;
    }
  } catch { /* non-blocking */ }

  if (alerted && !claimedAtomically) {
    try {
      await db
        .from('club_invite_ticket_queue')
        .update({ host_alert_sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('invite_code', cleanCode);
    } catch { /* non-blocking */ }
  } else if (!alerted && claimedAtomically) {
    try {
      await db
        .from('club_invite_ticket_queue')
        .update({ host_alert_sent_at: null, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('invite_code', cleanCode);
    } catch { /* non-blocking */ }
  }

  return { queued, alerted, riskLevel, riskFlags };
}
