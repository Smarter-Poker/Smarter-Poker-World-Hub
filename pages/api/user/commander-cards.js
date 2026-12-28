/**
 * GET /api/user/commander-cards
 *
 * Returns the signed-in player's linked Club Commander memberships (`commander_members`
 * where `user_id = auth.uid()`) along with their authoritative `CMD-...` `qr_code`
 * (or `member_number` fallback - never `member.id` UUID and never client-fabricated
 * base64 JSON) so `/hub/commander/player-card` renders a real scannable QR code
 * accepted by front-desk, kiosk, cage, and dealer scanners.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

const RESTRICTED_STATUSES = new Set(['banned', 'suspended', 'self_excluded']);

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('user/commander-cards');
    _supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return _supabase;
}

export function resolveAuthoritativeMemberQr(member) {
  if (!member || typeof member !== 'object') return null;
  const status = String(member.membership_status || 'active').trim().toLowerCase();
  if (RESTRICTED_STATUSES.has(status)) return null;
  const qr = typeof member.qr_code === 'string' ? member.qr_code.trim() : '';
  if (qr) return qr;
  const num = typeof member.member_number === 'string' ? member.member_number.trim() : '';
  if (num) return num;
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    if (req.method !== 'GET') {
      res.setHeader('Allow', ['GET']);
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    const supabase = getSupabase();
    const { user, error: authErr } = await getServerUserWithFallback(req, supabase);
    if (authErr || !user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication Required' });
    }

    const { data: rows, error: membersErr } = await supabase
      .from('commander_members')
      .select('id, venue_id, member_number, qr_code, first_name, last_name, membership_tier, membership_status, membership_expires, comp_balance, time_balance_minutes, total_visits, total_hours_played, last_visit, created_at')
      .eq('user_id', user.id)
      .order('last_visit', { ascending: false, nullsFirst: false })
      .limit(50);

    if (membersErr) {
      console.warn('[api/user/commander-cards] members lookup failed:', membersErr.message || membersErr);
      return res.status(500).json({ success: false, error: 'Could Not Load Club Memberships' });
    }

    const members = Array.isArray(rows) ? rows : [];
    const venueIds = [...new Set(members.map((m) => m.venue_id).filter((v) => v !== null && v !== undefined))];
    const venueById = new Map();

    for (let start = 0; start < venueIds.length; start += 50) {
      const batch = venueIds.slice(start, start + 50);
      const { data: venues, error: venuesErr } = await supabase
        .from('poker_venues')
        .select('id, name, city, state, logo_url')
        .in('id', batch);
      if (venuesErr) {
        console.warn('[api/user/commander-cards] venues lookup warning:', venuesErr.message || venuesErr);
      } else {
        for (const v of venues || []) {
          venueById.set(String(v.id), v);
        }
      }
    }

    const memberships = members.map((m) => {
      const venue = venueById.get(String(m.venue_id)) || null;
      const status = String(m.membership_status || 'active').trim().toLowerCase();
      const restricted = RESTRICTED_STATUSES.has(status);
      const qrPayload = resolveAuthoritativeMemberQr(m);
      return {
        member_id: m.id,
        venue_id: m.venue_id,
        venue_name: venue?.name || `Club #${m.venue_id}`,
        venue_city: venue?.city || null,
        venue_state: venue?.state || null,
        venue_logo_url: venue?.logo_url || null,
        member_number: m.member_number || null,
        qr_code: restricted ? null : (qrPayload || null),
        first_name: m.first_name || null,
        last_name: m.last_name || null,
        membership_tier: m.membership_tier || 'bronze',
        membership_status: status,
        restricted,
        membership_expires: m.membership_expires || null,
        comp_balance: Number.isFinite(Number(m.comp_balance)) ? Number(m.comp_balance) : 0,
        time_balance_minutes:
          m.time_balance_minutes !== null
          && m.time_balance_minutes !== undefined
          && Number.isFinite(Number(m.time_balance_minutes))
            ? Number(m.time_balance_minutes)
            : null,
        total_visits: Number.isFinite(Number(m.total_visits)) ? Number(m.total_visits) : 0,
        total_hours_played: Number.isFinite(Number(m.total_hours_played))
          ? Math.round(Number(m.total_hours_played) * 10) / 10
          : 0,
        created_at: m.created_at || null,
      };
    });

    return res.status(200).json({
      success: true,
      data: { memberships },
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch { /* ignore reporter error */ }
    console.warn('[api/user/commander-cards] unexpected error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  }
}
