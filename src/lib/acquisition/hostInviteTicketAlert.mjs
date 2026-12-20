// Server-only ticket queue, duplicate risk and live tournament lookup.
// public.fn_club_invite_emit_joined owns host delivery. Signup callbacks
// can race, repeat, or precede membership and must never alert the host.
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

function cleanShort(value, max = 80) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

export async function recordClubInviteSignup(
  db,
  {
    userId,
    email = '',
    firstName = '',
    lastName = '',
    username = '',
    inviteCode = '',
    clubId = KINGS_CLUB_UUID,
    inviterId = OWNER_USER_ID,
    authMethod = 'unknown',
    utm = null,
    deviceId = '',
    phoneVerified = false,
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

  // Only first-time queue entries should contribute a signup milestone.
  let existingRow = null;
  try {
    const { data } = await db
      .from('club_invite_ticket_queue')
      .select('id')
      .eq('user_id', userId)
      .eq('invite_code', cleanCode)
      .maybeSingle();
    existingRow = data || null;
  } catch { /* ignore lookup failure */ }

  // A pending application is not a join. Never overwrite an existing
  // positive result if a later lookup fails or finds no active member.
  let isClubJoined = false;
  try {
    const { data: memberRow } = await db
      .from('club_members')
      .select('user_id, status')
      .eq('club_id', resolvedClubId)
      .eq('user_id', userId)
      .maybeSingle();
    isClubJoined = memberRow?.user_id === userId && ['active', 'approved'].includes(memberRow.status);
  } catch { /* non-blocking membership check */ }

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

  return { queued, alerted: false, riskLevel, riskFlags };
}
