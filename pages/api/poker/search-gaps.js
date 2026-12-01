/**
 * POST /api/poker/search-gaps
 *
 * Records a Poker Near Me search that found nothing, so coverage work follows
 * real demand (discovery item 3). Body: { surface, query, filters, city, state }.
 *
 * Privacy: the body is reduced to the normalizeSearchGap shape before it is
 * stored (query, whitelisted filters, coarse city and two-letter state). No
 * user id, coordinate, IP or free-form field is ever written; the database
 * function pnm_record_search_gap normalizes again and is the only writer.
 * Staff read the totals at /hub/admin/pnm-search-gaps.
 */
import { createClient } from '@supabase/supabase-js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { normalizeSearchGap } from '../../../src/lib/poker-near-me/discoverySearch.mjs';

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } };

let client = null;
function serviceClient() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  const record = normalizeSearchGap(req.body);
  if (!record) return res.status(400).json({ success: false, error: 'A search query or filter is required' });
  const sb = serviceClient();
  if (!sb) return res.status(503).json({ success: false, error: 'Search demand recording unavailable' });
  try {
    const { data, error } = await sb.rpc('pnm_record_search_gap', {
      p_surface: record.surface,
      p_query: record.query,
      p_filters: record.filters,
      p_city: record.city,
      p_state: record.state,
    });
    if (error) throw error;
    return res.status(202).json({ success: true, recorded: true, count: Number(data) || 1 });
  } catch (error) {
    try { reportApiError(error, req); } catch (_) { /* reporting is best effort */ }
    return res.status(503).json({ success: false, error: 'Search demand recording unavailable' });
  }
}
