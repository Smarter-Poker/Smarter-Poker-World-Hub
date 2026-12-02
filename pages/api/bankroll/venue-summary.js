/**
 * Authenticated Personal Bankroll Venue Summary API
 * GET /api/bankroll/venue-summary?venue_id=<poker_venues.id>
 *
 * Returns the signed-in player's own session count, win rate, and net profit/loss
 * at a Poker Near Me venue (joined via bankroll_locations.poker_venue_id -> bankroll_ledger).
 * Strictly JWT-authenticated and never cached in shared CDN storage.
 */
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { getServiceSupabase as getSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { guardBankrollRequest } from '../../../src/lib/bankroll/apiGuard.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    const user = await guardBankrollRequest(req, res, {
      methods: ['GET'],
      verify: (request) => getServerUserWithFallback(request, getSupabase()),
    });
    if (!user) return;

    const rawId = Array.isArray(req.query.venue_id) ? req.query.venue_id[0] : req.query.venue_id;
    const venueId = rawId && /^\d+$/.test(String(rawId).trim()) ? parseInt(String(rawId).trim(), 10) : null;
    if (!venueId) {
      return res.status(400).json({ success: false, error: 'Valid numeric venue_id is required' });
    }

    const supabase = getSupabase();
    const { data: locations, error: locErr } = await supabase
      .from('bankroll_locations')
      .select('id, name')
      .eq('user_id', user.id)
      .eq('poker_venue_id', venueId)
      .limit(50);

    if (locErr) throw locErr;
    const locationIds = (locations || []).map((l) => l.id).filter(Boolean);

    if (locationIds.length === 0) {
      return res.status(200).json({
        success: true,
        venue_id: venueId,
        hasHistory: false,
        sessionCount: 0,
        winningSessions: 0,
        totalNet: 0,
        avgNet: 0,
        lastPlayed: null,
      });
    }

    const { data: entries, error: ledErr } = await supabase
      .from('bankroll_ledger')
      .select('net_result, gross_in, gross_out, entry_date, category, is_revision')
      .eq('user_id', user.id)
      .in('location_id', locationIds.slice(0, 50))
      .order('entry_date', { ascending: false })
      .limit(500);

    if (ledErr) throw ledErr;

    const sessions = (entries || []).filter((e) => !e.is_revision);
    const sessionCount = sessions.length;
    let totalNet = 0;
    let winningSessions = 0;
    for (const s of sessions) {
      const net = Number.isFinite(Number(s.net_result))
        ? Number(s.net_result)
        : (Number(s.gross_out) || 0) - (Number(s.gross_in) || 0);
      totalNet += net;
      if (net > 0) winningSessions += 1;
    }

    return res.status(200).json({
      success: true,
      venue_id: venueId,
      hasHistory: sessionCount > 0,
      sessionCount,
      winningSessions,
      winRatePct: sessionCount > 0 ? Math.round((winningSessions / sessionCount) * 100) : 0,
      totalNet: Math.round(totalNet * 100) / 100,
      avgNet: sessionCount > 0 ? Math.round((totalNet / sessionCount) * 100) / 100 : 0,
      lastPlayed: sessions[0]?.entry_date || null,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch (_) { /* ignore */ }
    console.warn('[bankroll/venue-summary] Error:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Unable to load personal venue summary' });
  }
}
