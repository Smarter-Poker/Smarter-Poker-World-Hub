/**
 * Club Commander Member Invite Resolver
 *
 * GET /api/commander-invite/resolve?token=<raw>
 *
 * Validates raw token shape, hashes with SHA-256, looks up the invite via
 * service-role client, and returns minimal non-PII preview details for the
 * landing page. Never returns id_number, date_of_birth, address, or phone.
 */
import crypto from 'node:crypto';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

const TOKEN_RE = /^[A-Za-z0-9_-]{24,128}$/;
const RESTRICTED_MEMBER_STATUSES = new Set(['banned', 'suspended', 'self_excluded']);
const SELF_EXCLUSION_TAG_RE = /\[SELF_EXCLUSION(?::([^\]]*))?\]/gi;
const ISO_TIMESTAMP_RE = /(\d{4}-\d{2}-\d{2}T[0-9:.]+(?:Z|[+-]\d{2}:?\d{2})?)/i;
const ISO_DATE_RE = /(\d{4}-\d{2}-\d{2})/;

export function hasActiveSelfExclusionNote(notes, nowMs = Date.now()) {
  if (typeof notes !== 'string' || !notes) return false;
  SELF_EXCLUSION_TAG_RE.lastIndex = 0;
  let match;
  while ((match = SELF_EXCLUSION_TAG_RE.exec(notes)) !== null) {
    const raw = String(match[1] || '').trim();
    if (!raw || /permanent|indefinite|active|lifetime/i.test(raw)) {
      return true;
    }
    const tsMatch = ISO_TIMESTAMP_RE.exec(raw);
    if (tsMatch) {
      const tsMs = Date.parse(tsMatch[1]);
      if (!Number.isFinite(tsMs) || tsMs > nowMs) return true;
      continue;
    }
    const dateMatch = ISO_DATE_RE.exec(raw);
    if (dateMatch) {
      const endOfDayMs = Date.parse(`${dateMatch[1]}T23:59:59.999Z`);
      if (!Number.isFinite(endOfDayMs) || endOfDayMs > nowMs) return true;
      continue;
    }
    // Fail-safe: an unparseable [SELF_EXCLUSION:...] tag without a past date stays active.
    return true;
  }
  return false;
}

export function isMemberRestricted(member, nowMs = Date.now()) {
  if (!member || typeof member !== 'object') return false;
  const status = String(member.membership_status || '').trim().toLowerCase();
  if (RESTRICTED_MEMBER_STATUSES.has(status)) return true;
  return hasActiveSelfExclusionNote(member.notes, nowMs);
}

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('commander-invite/resolve');
    _supabase = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return _supabase;
}

export function maskEmailHint(rawEmail) {
  if (typeof rawEmail !== 'string') return null;
  const trimmed = rawEmail.trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return null;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!domain || !domain.includes('.')) return null;
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const rawParam = Array.isArray(req.query?.token) ? req.query.token[0] : req.query?.token;
    const rawToken = typeof rawParam === 'string' ? rawParam.trim() : '';
    if (!TOKEN_RE.test(rawToken)) {
      return res.status(404).json({ ok: false, status: 'not_found' });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
    const supabase = getSupabase();

    const { data: invite, error: inviteErr } = await supabase
      .from('commander_member_invites')
      .select('id, venue_id, member_id, email, expires_at, claimed_at, claimed_by_user_id')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (inviteErr) {
      throw inviteErr;
    }
    if (!invite) {
      return res.status(404).json({ ok: false, status: 'not_found' });
    }

    const [{ data: venue, error: venueErr }, { data: member, error: memberErr }] = await Promise.all([
      supabase
        .from('poker_venues')
        .select('id, name, city, state')
        .eq('id', invite.venue_id)
        .maybeSingle(),
      supabase
        .from('commander_members')
        .select('first_name, email, user_id, membership_status, notes')
        .eq('id', invite.member_id)
        .maybeSingle(),
    ]);

    if (venueErr) throw venueErr;
    if (memberErr) throw memberErr;
    if (!venue) {
      return res.status(404).json({ ok: false, status: 'not_found' });
    }

    const isRestricted = isMemberRestricted(member);
    const isClaimed = Boolean(invite.claimed_at || invite.claimed_by_user_id || member?.user_id);
    const expiresMs = invite.expires_at ? Date.parse(invite.expires_at) : NaN;
    const isExpired = !isClaimed && (!Number.isFinite(expiresMs) || expiresMs <= Date.now());
    const status = isRestricted ? 'restricted' : isClaimed ? 'claimed' : isExpired ? 'expired' : 'valid';

    const rawEmail = String(invite.email || member?.email || '').trim().toLowerCase() || null;
    let verifiedOwnEmail = false;
    const authHeader = typeof req.headers?.authorization === 'string' ? req.headers.authorization.trim() : '';
    if (status === 'valid' && !member?.user_id && rawEmail && /^Bearer\s+\S+/i.test(authHeader) && typeof supabase.auth?.getUser === 'function') {
      const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
      const { data: authData, error: authErr } = await supabase.auth.getUser(jwt).catch(() => ({ data: null, error: true }));
      const callerEmail = String(authData?.user?.email || '').trim().toLowerCase();
      if (!authErr && callerEmail && callerEmail === rawEmail) {
        verifiedOwnEmail = true;
      }
    }
    const memberPayload = {
      firstName: member?.first_name ? String(member.first_name).trim() : null,
      emailHint: maskEmailHint(rawEmail),
      ...(verifiedOwnEmail ? { email: rawEmail } : {}),
    };

    return res.status(200).json({
      ok: true,
      status,
      club: {
        id: venue.id,
        name: venue.name || 'Your Poker Club',
        city: venue.city || null,
        state: venue.state || null,
      },
      member: memberPayload,
      alreadyLinked: Boolean(member?.user_id),
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try {
      reportApiError(err, req);
    } catch (_reportErr) {
      // ignore error reporter failure
    }
    if (!res.headersSent) {
      return res.status(500).json({ ok: false, error: 'Internal server error' });
    }
  }
}
