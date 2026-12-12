/**
 * Authenticated Idempotent Commander -> Bankroll Session Import API
 *
 * POST /api/bankroll/import-commander-session
 *   Syncs a completed Club Commander cash session or tournament cash directly
 *   into the authenticated player's World Hub Bankroll Tracker (`bankroll_ledger`).
 *
 * Security & Accounting Invariants:
 *   - Strictly JWT-authenticated via guardBankrollRequest + getServerUserWithFallback.
 *   - Idempotent via unique `external_ref` (`commander:<session_id>`): duplicate
 *     submissions return 200 `{ success: true, already_imported: true }` instead
 *     of double-counting the session.
 *   - Validates category against real `bankroll_ledger_category_check` values
 *     (`poker_cash` or `poker_mtt`) and validates non-negative finite USD amounts.
 *   - Never cached in shared CDN storage (`Cache-Control: private, no-store, max-age=0`).
 */
import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { getServiceSupabase as getSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { guardBankrollRequest } from '../../../src/lib/bankroll/apiGuard.mjs';
import { isExternalRefConflict } from '../../../src/lib/bankroll/ledgerBatch.mjs';

const ALLOWED_CATEGORIES = new Set(['poker_cash', 'poker_mtt']);
const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeAmount(val) {
  if (val === null || val === undefined || val === '') return 0;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > 10000000) return null;
  return Math.round(n * 100) / 100;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Authorization, Cookie');

  try {
    if (!applyRateLimit(req, res, LIMITS.write)) return;

    const user = await guardBankrollRequest(req, res, {
      methods: ['POST'],
      verify: (request) => getServerUserWithFallback(request, getSupabase()),
    });
    if (!user) return;

    const {
      session_id,
      venue_id,
      venue_name,
      category = 'poker_cash',
      entry_date,
      start_time,
      end_time,
      buy_in,
      cash_out,
      stakes,
      game_type,
      tournament_name,
      finish_position,
      field_size,
      notes,
    } = req.body || {};

    if (!ALLOWED_CATEGORIES.has(category)) {
      return res.status(400).json({
        success: false,
        error: 'category must be poker_cash or poker_mtt',
      });
    }

    const grossIn = sanitizeAmount(buy_in);
    const grossOut = sanitizeAmount(cash_out);
    if (grossIn === null || grossOut === null) {
      return res.status(400).json({
        success: false,
        error: 'buy_in and cash_out must be valid non-negative USD numbers',
      });
    }
    if (grossIn === 0 && grossOut === 0 && category === 'poker_cash') {
      return res.status(400).json({
        success: false,
        error: 'Provide a non-zero buy_in or cash_out amount',
      });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const resolvedDate = entry_date && ISO_DAY_RE.test(String(entry_date).trim())
      ? String(entry_date).trim()
      : todayIso;

    const cleanSessionId = String(session_id || `${venue_id || 'club'}-${resolvedDate}-${grossIn}-${grossOut}`)
      .trim()
      .replace(/[^a-zA-Z0-9:_-]/g, '')
      .slice(0, 80);
    const externalRef = `commander:${cleanSessionId}`;

    const supabase = getSupabase();

    // Idempotency pre-check: avoid duplicate writes for the same Commander session
    const { data: existingRow } = await supabase
      .from('bankroll_ledger')
      .select('id, category, entry_date, gross_in, gross_out, external_ref')
      .eq('user_id', user.id)
      .eq('external_ref', externalRef)
      .eq('is_revision', false)
      .maybeSingle();

    if (existingRow) {
      return res.status(200).json({
        success: true,
        already_imported: true,
        entry: existingRow,
      });
    }

    // Resolve or create bankroll_locations record linked to poker_venue_id when provided
    let locationId = null;
    const numericVenueId = venue_id != null && /^\d+$/.test(String(venue_id).trim())
      ? parseInt(String(venue_id).trim(), 10)
      : null;

    if (numericVenueId) {
      const { data: existingLoc } = await supabase
        .from('bankroll_locations')
        .select('id')
        .eq('user_id', user.id)
        .eq('poker_venue_id', numericVenueId)
        .limit(1)
        .maybeSingle();
      if (existingLoc?.id) {
        locationId = existingLoc.id;
      } else {
        const cleanVenueName = String(venue_name || `Commander Room #${numericVenueId}`).trim().slice(0, 120);
        const { data: createdLoc } = await supabase
          .from('bankroll_locations')
          .insert({
            user_id: user.id,
            name: cleanVenueName,
            venue_type: 'poker_club',
            poker_venue_id: numericVenueId,
          })
          .select('id')
          .maybeSingle();
        if (createdLoc?.id) locationId = createdLoc.id;
      }
    } else if (venue_name && String(venue_name).trim()) {
      const cleanVenueName = String(venue_name).trim().slice(0, 120);
      const { data: existingByName } = await supabase
        .from('bankroll_locations')
        .select('id')
        .eq('user_id', user.id)
        .eq('name', cleanVenueName)
        .limit(1)
        .maybeSingle();
      if (existingByName?.id) {
        locationId = existingByName.id;
      } else {
        const { data: createdLoc } = await supabase
          .from('bankroll_locations')
          .insert({
            user_id: user.id,
            name: cleanVenueName,
            venue_type: 'poker_club',
            poker_venue_id: null,
          })
          .select('id')
          .maybeSingle();
        if (createdLoc?.id) locationId = createdLoc.id;
      }
    }

    const ledgerRow = {
      user_id: user.id,
      category,
      location_id: locationId,
      entry_date: resolvedDate,
      start_time: start_time ? String(start_time).slice(0, 32) : null,
      end_time: end_time ? String(end_time).slice(0, 32) : null,
      gross_in: grossIn,
      gross_out: grossOut,
      stakes: stakes ? String(stakes).trim().slice(0, 40) : null,
      game_type: game_type ? String(game_type).trim().toUpperCase().slice(0, 32) : 'NLH',
      tournament_name: category === 'poker_mtt' && tournament_name
        ? String(tournament_name).trim().slice(0, 120)
        : null,
      buy_in_amount: category === 'poker_mtt' ? grossIn : null,
      finish_position: Number.isInteger(Number(finish_position)) && Number(finish_position) > 0
        ? Number(finish_position)
        : null,
      field_size: Number.isInteger(Number(field_size)) && Number(field_size) > 0
        ? Number(field_size)
        : null,
      notes: notes ? String(notes).trim().slice(0, 500) : 'Synced from Club Commander live floor',
      is_revision: false,
      external_ref: externalRef,
    };

    const { data: inserted, error: insertErr } = await supabase
      .from('bankroll_ledger')
      .insert(ledgerRow)
      .select('id, category, location_id, entry_date, gross_in, gross_out, stakes, game_type, external_ref')
      .maybeSingle();

    if (insertErr) {
      if (isExternalRefConflict(insertErr)) {
        return res.status(200).json({
          success: true,
          already_imported: true,
          external_ref: externalRef,
        });
      }
      throw insertErr;
    }

    return res.status(201).json({
      success: true,
      already_imported: false,
      entry: inserted,
      net_result: Math.round((grossOut - grossIn) * 100) / 100,
    });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try { reportApiError(err, req); } catch (_e) { /* non-fatal */ }
    console.warn('[bankroll/import-commander-session] Error:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Unable to import Commander session' });
    }
  }
}
