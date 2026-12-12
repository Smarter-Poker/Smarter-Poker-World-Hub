/**
 * Authenticated Personal Bankroll Venue Summary API
 * GET /api/bankroll/venue-summary?venue_id=<poker_venues.id>
 *
 * Returns the signed-in player's own session count, win rate, and net profit/loss
 * at a Poker Near Me venue (joined via bankroll_locations.poker_venue_id -> bankroll_ledger).
 * Uses the exact same ledgerMath accounting rules as Bankroll Manager:
 *   - is_revision = false in SQL
 *   - SESSION_CATEGORIES only (never deposits, withdrawals, or expenses)
 *   - whole-cent integer summation via entryCents / centsToDollars
 *   - full pagination via fetchAllRows
 * Strictly JWT-authenticated and never cached in shared CDN storage.
 */
import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { getServiceSupabase as getSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { guardBankrollRequest } from '../../../src/lib/bankroll/apiGuard.mjs';
import {
  SESSION_CATEGORIES,
  centsToDollars,
  entryCents,
  isCurrentRow,
  isSessionRow,
} from '../../../src/lib/bankroll/ledgerMath.mjs';
import { fetchAllRows } from '../../../src/lib/bankroll/ledgerReport.mjs';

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
    const trimmedId = rawId != null ? String(rawId).trim() : '';
    const parsedId = /^\d+$/.test(trimmedId) ? Number(trimmedId) : NaN;
    const venueId = Number.isSafeInteger(parsedId) && parsedId > 0 && parsedId <= 2147483647 ? parsedId : null;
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
    const locationIds = (locations || []).map((l) => l.id).filter(Boolean).slice(0, 50);

    if (locationIds.length === 0) {
      return res.status(200).json({
        success: true,
        venue_id: venueId,
        hasHistory: false,
        sessionCount: 0,
        winningSessions: 0,
        winRatePct: 0,
        totalNet: 0,
        avgNet: 0,
        lastPlayed: null,
      });
    }

    const entries = await fetchAllRows(() =>
      supabase
        .from('bankroll_ledger')
        .select('id, gross_in, gross_out, entry_date, created_at, category, is_revision')
        .eq('user_id', user.id)
        .eq('is_revision', false)
        // in-list: bounded fixed SESSION_CATEGORIES constant
        .in('category', SESSION_CATEGORIES)
        .in('location_id', locationIds.slice(0, 50))
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false }),
    );

    const sessions = (entries || []).filter((e) => isCurrentRow(e) && isSessionRow(e));
    const sessionCount = sessions.length;
    let totalCents = 0;
    let winningSessions = 0;
    for (const s of sessions) {
      const netCents = entryCents(s);
      totalCents += netCents;
      if (netCents > 0) winningSessions += 1;
    }

    return res.status(200).json({
      success: true,
      venue_id: venueId,
      hasHistory: sessionCount > 0,
      sessionCount,
      winningSessions,
      winRatePct: sessionCount > 0 ? Math.round((winningSessions / sessionCount) * 100) : 0,
      totalNet: centsToDollars(totalCents),
      avgNet: sessionCount > 0 ? centsToDollars(totalCents / sessionCount) : 0,
      lastPlayed: sessions[0]?.entry_date || null,
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_) { /* ignore */ }
    console.warn('[bankroll/venue-summary] Error:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Unable to load personal venue summary' });
  }
}
