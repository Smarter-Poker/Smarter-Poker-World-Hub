import { readVipEntitlement } from '../../../../src/lib/gates/serverFeatureGate';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

import { maskHandRowsForViewer } from '../../../../src/lib/club-arena/handHistoryForViewer.mjs';
let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/engine/hand-history');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  // 2026-12-10 (security lane W2-D): this route no longer writes hands. Its
  // POST inserted a caller-built row into the live Club Arena hand_history
  // table (any table_id, any players, any winners and pot, as long as the
  // caller listed themselves) and then settled arena referral grants for
  // every account the caller named. hand_history feeds club member stats,
  // position stats, daily missions, achievements and the "has played"
  // referral test, so a signed-in account could forge all of them. Nothing
  // posts here (the table client only reads history); the engine writes its
  // own hands. A write is refused before any sign-in or database work.
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {

    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'Unauthorized' });

    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    const user = authData?.user;
    if (authErr || !user) return res.status(401).json({ error: 'Invalid token' });

    const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
    const tableId = safeQ(req.query.tableId);
    const page = safeQ(req.query.page) || '0';
    const limit = safeQ(req.query.limit) || '20';
    if (!tableId) return res.status(400).json({ error: 'tableId required' });

    const offset = parseInt(page) * parseInt(limit);
    const lim = Math.min(parseInt(limit) || 20, 50);

    try {
      let handResult = await getSupabase()
        .from('hand_history')
        .select('*', { count: 'exact' })
        .eq('table_id', tableId)
        .contains('players', JSON.stringify([{ userId: user.id }]))
        .order('created_at', { ascending: false })
        .range(offset, offset + lim - 1);

      if (!handResult.error && (handResult.data || []).length === 0) {
        handResult = await getSupabase()
          .from('hand_history')
          .select('*', { count: 'exact' })
          .eq('table_id', tableId)
          .contains('players', JSON.stringify([{ id: user.id }]))
          .order('created_at', { ascending: false })
          .range(offset, offset + lim - 1);
      }

      const { data, error, count } = handResult;

      if (error) {
        console.warn('[hand-history] Query error:', error.message);
        return res.status(500).json({ error: 'Failed to fetch hand history' });
      }

      // 2026-12-08: the service role reads every column, so an anonymous
      // hand's other seats are aliased here by the same rule as the
      // hand_history_for_viewer view before they reach the player.
      const visible = await maskHandRowsForViewer(getSupabase(), data || [], user.id);

      // The street by street log of a hand older than 7 days is a member feature,
      // as it is in Club Arena. Every result and all the money on the hand stay.
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const isOld = (hand) => Date.parse(hand.created_at) < cutoff;
      const entitlement = visible.rows.some(isOld) ? await readVipEntitlement(getSupabase(), user.id) : null;
      const hands = entitlement?.state === 'none'
        ? visible.rows.map((hand) => (isOld(hand) ? { ...hand, actions: null, actions_locked: true } : hand))
        : visible.rows;

      return res.status(200).json({
        hands,
        total: count || 0,
        page: parseInt(page),
        limit: lim,
      });
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('[hand-history] Error:', err);
      return res.status(500).json({ error: 'Internal server error' });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
